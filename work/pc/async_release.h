
#include "prepared_handoff.h"
#define ASYNC_POOL_BYTES (128u*1024u*1024u)
#define ASYNC_OUTPUT_BYTES (64u*1024u*1024u)
typedef struct {NFPCSourceFrame*frame;NFHostIndexedInput*input;NFPCScene*scene;NFPCRetainedSurfacePlan*plan;uint64_t gen,epoch,seq;double published,started,ready;} NFHostPreparedJob;
static int async_prepare_mode,async_shrink_mode,async_fifo_mode;
static uint64_t async_fifo_waits,async_fifo_final[8];
static uint64_t async_shrink_attempts,async_shrink_successes,async_shrink_failures,async_shrink_released_bytes;
static NFPreparedHandoff*async_pool;
static HANDLE cpu_prepare_handle,cpu_prepare_wake;
static int async_cpu_busy;
static uint64_t async_created,async_destroyed,async_completed,async_published,async_stale,async_failed,async_backpressure,async_overbudget,async_pool_final[16];
static int current(uint64_t,uint64_t);
static void async_job_free(void*opaque){
 NFHostPreparedJob*j=opaque;if(!j)return;
 nf_pc_scene_free(j->scene);nf_pc_retained_surface_plan_free(j->plan);indexed_input_free(j->input);nf_pc_source_frame_free(j->frame);free(j);InterlockedIncrement64((LONG64*)&async_destroyed);
}
/* Existing frame/parts/snapshot budgets remain. The lease conservatively holds
   ALL these owned inputs plus64MiB for the output scene+plan until adoption.
   Constructor temporary allocations/GPU/history retain their existing limits. */
static size_t async_raw_charge(NFPCSourceFrame*f,NFHostIndexedInput*input){
 uint64_t fi[8],si[7];size_t bytes=sizeof(NFHostPreparedJob)+sizeof(NFHostIndexedInput);
 if(!input||!input->count||input->count>2||!input->retained_reads||!nf_pc_source_frame_info(f,fi)||!nf_pc_retained_read_snapshot_info(input->retained_reads,si))return 0;
 if(fi[5]>ASYNC_OUTPUT_BYTES||si[4]>ASYNC_OUTPUT_BYTES)return 0;
 if(input->early_skies){uint64_t bi[8];if(!nf_pc_early_sky_batch_info(input->early_skies,bi)||bi[5]>bi[6]||bi[6]>EARLY_SKY_HISTORY_BYTES)return 0;bytes+=(size_t)bi[6];}
 if(input->source_poses){uint64_t bi[8];if(!nf_source_pose_batch_info(input->source_poses,bi)||bi[5]>65536)return 0;bytes+=(size_t)bi[5];}
 bytes+=(size_t)fi[5]+(size_t)si[4];if(bytes>ASYNC_POOL_BYTES)return 0;
 for(unsigned i=0;i<input->count;i++){uint64_t pi[12];if(!indexed_core.info(input->parts[i],pi)||pi[8]>ASYNC_OUTPUT_BYTES||pi[8]>ASYNC_POOL_BYTES-bytes)return 0;bytes+=(size_t)pi[8];}
 if(bytes>ASYNC_POOL_BYTES-ASYNC_OUTPUT_BYTES-nf_prepared_lease_overhead())return 0;
 return bytes+ASYNC_OUTPUT_BYTES;
}
#include "async_input_fifo.h"
static void async_sync_key(NFPreparedHandoff*pool,uint64_t gen,uint64_t ep){
 if(!pool||!ep)return;
 uint64_t v[16];if(nf_prepared_info(pool,v)&&gen>v[0])nf_prepared_reset(pool,gen,ep);
 if(async_input_pool){uint64_t raw[16];if(nf_prepared_info(async_input_pool,raw)&&gen>raw[0])nf_prepared_reset(async_input_pool,gen,ep);}
 if(cpu_prepare_wake)SetEvent(cpu_prepare_wake);
}
/* Worker owns the completed lease while a full FIFO drains. Reset/close/
   shutdown cancels; no game-thread waiting, new allocations or lock-held sleep. */
static int async_publish_ready(NFPreparedHandoff*pool,NFPreparedLease*lease,const NFHostPreparedJob*j){
 for(;;){
  if(nf_prepared_publish_take(pool,lease))return 1;
  if(!async_fifo_mode||!InterlockedCompareExchange(&running,0,0))return 0;
  uint64_t v[16];if(!nf_prepared_info(pool,v)||v[6]||v[0]!=j->gen||v[1]!=j->epoch||j->seq<=v[15])return 0;
  async_fifo_waits++;WaitForSingleObject(cpu_prepare_wake,1);
 }
}
static DWORD WINAPI preparation_thread(void*unused){
 (void)unused;
 while(InterlockedCompareExchange(&running,0,0)){
  NFPCSourceFrame*f=NULL;NFHostIndexedInput*input=NULL;NFPreparedLease*lease=NULL;NFPreparedHandoff*pool;uint64_t gen=0,ep=0,seq=0;double published_wall=0;int oversized=0;
  if(async_input_fifo_mode){
   EnterCriticalSection(&mutex);pool=async_pool;LeaveCriticalSection(&mutex);
   lease=input_fifo_receive(pool,&f,&input,&gen,&ep,&seq,&published_wall);
   if(f){EnterCriticalSection(&mutex);async_cpu_busy=1;LeaveCriticalSection(&mutex);}
  }else{
  EnterCriticalSection(&mutex);pool=async_pool;
  if(pending&&pool){uint64_t v[16];gen=generation;ep=epoch;seq=sequence;
   if(nf_prepared_info(pool,v)&&v[0]==gen&&v[1]==ep){size_t charge=async_raw_charge(pending,pending_indexed);
    if(charge)lease=nf_prepared_reserve(pool,gen,ep,seq,charge);else oversized=1;
    if(lease||oversized){f=pending;pending=NULL;input=pending_indexed;pending_indexed=NULL;published_wall=pending_publish_wall;pending_publish_wall=0;async_cpu_busy=1;}
    else async_backpressure++;
   }
  }
  LeaveCriticalSection(&mutex);
  }
  if(!f){WaitForSingleObject(cpu_prepare_wake,1);continue;}
  if(oversized){async_overbudget++;indexed_input_free(input);nf_pc_source_frame_free(f);goto finished;}
  NFHostPreparedJob*j=calloc(1,sizeof(*j));
  if(!j){indexed_input_free(input);nf_pc_source_frame_free(f);nf_prepared_dispose(lease);async_failed++;goto finished;}
  j->frame=f;j->input=input;j->gen=gen;j->epoch=ep;j->seq=seq;j->published=published_wall;InterlockedIncrement64((LONG64*)&async_created);
  if(!nf_prepared_bind_take(lease,j,async_job_free)){async_job_free(j);nf_prepared_dispose(lease);async_failed++;goto finished;}
  double start=now();j->started=start;if(published_wall>0)measured(M_CPU_QUEUE,published_wall);
  uint64_t released_info[7]={0};
  NFPCRetainedReadSnapshot*reads=input->retained_reads;
  if(async_shrink_mode && !nf_pc_retained_read_snapshot_info(reads,released_info))released_info[4]=0;
  input->retained_reads=NULL;retained_build_attempts++;
  NFPCSceneRoadMaterials*decoded=nf_pc_retained_read_snapshot_decode(reads,f,64u*1024u*1024u);
  if(decoded){j->plan=nf_pc_retained_surface_plan_prepare_with_materials(decoded,reads,64u*1024u*1024u);
   if(j->plan){j->scene=nf_pc_scene_road_materials_take_scene(decoded,f,4u*1024u*1024u);if(j->scene)decoded_scene_reuses++;else decoded_scene_transfer_failures++;}
   nf_pc_scene_road_materials_free(decoded);
  }
  nf_pc_retained_read_snapshot_free(reads);double seconds=now()-start;retained_build_seconds+=seconds;if(seconds>retained_build_max_seconds)retained_build_max_seconds=seconds;
  uint64_t si[8],pi[7];int good=j->scene&&j->plan&&nf_pc_scene_info(j->scene,si)&&nf_pc_retained_surface_plan_info(j->plan,pi)&&si[6]<=ASYNC_OUTPUT_BYTES&&pi[6]<=ASYNC_OUTPUT_BYTES-si[6];
  measured(M_CPU_PREPARE,start);
  if(!good){retained_build_failures++;async_failed++;nf_prepared_dispose(lease);goto finished;}
  if(async_shrink_mode){
   /* The read snapshot was freed above. Keep all still-owned inputs plus
      the actual immutable output. No credit until decode and free complete. */
   uint64_t key[4];async_shrink_attempts++;
   if(nf_prepared_payload(lease,key)!=j||key[3]<ASYNC_OUTPUT_BYTES||
      released_info[4]>key[3]-ASYNC_OUTPUT_BYTES){
    async_shrink_failures++;async_failed++;nf_prepared_dispose(lease);goto finished;
   }
   size_t actual=(size_t)(key[3]-ASYNC_OUTPUT_BYTES-released_info[4]+si[6]+pi[6]);
   if(!nf_prepared_shrink(lease,actual)){async_shrink_failures++;async_failed++;nf_prepared_dispose(lease);goto finished;}
   async_shrink_successes++;async_shrink_released_bytes+=key[3]-actual;
  }
  retained_build_successes++;async_completed++;j->ready=now();
  if(!InterlockedCompareExchange(&running,0,0)||!async_publish_ready(pool,lease,j)){
   EnterCriticalSection(&mutex);int stale=!current(gen,ep);LeaveCriticalSection(&mutex);if(stale)async_stale++;nf_prepared_dispose(lease);
  }else{async_published++;SetEvent(wake);}
finished:
  EnterCriticalSection(&mutex);async_cpu_busy=0;LeaveCriticalSection(&mutex);
 }
 return 0;
}
static NFHostPreparedJob* async_receive(NFPreparedHandoff*pool,uint64_t gen,uint64_t ep,NFPreparedLease**out){
 if(!pool)return NULL;
 NFPreparedLease*lease=nf_prepared_take(pool,gen,ep);if(!lease)return NULL;uint64_t key[4];NFHostPreparedJob*j=nf_prepared_payload(lease,key);
 if(!j||j->gen!=key[0]||j->epoch!=key[1]||j->seq!=key[2]){nf_prepared_dispose(lease);return NULL;}
 *out=lease;if(j->ready>0)measured(M_READY_QUEUE,j->ready);return j;
}
