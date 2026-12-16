/* Opt-in diagnostic policy. Select only a fully captured, proven endpoint.
   Never extrapolate geometry or use an endpoint from another epoch. */
static unsigned long long bounded_endpoint_uses;
static double bounded_endpoint_max_age;
static int nf_bounded_endpoint_reference(NFPCIndexedHistory*h,double target,
 uint64_t epoch,uint64_t generation,uint64_t proof[12]){
 uint64_t hi[16],si[8],header[8],last,verified[12];
 const void*data;size_t size;
 if(!nf_pc_indexed_history_info(h,hi)||!hi[3]||hi[12]!=epoch||hi[13]!=generation)return 0;
 NFPCIndexedScene*cache=nf_pc_indexed_history_cache(h,(unsigned)hi[3]-1);
 const NFPCScene*scene=cache?nf_pc_indexed_scene_source(cache):NULL;
 if(!scene||!nf_pc_scene_info(scene,si)||si[0]!=epoch||
    !nf_pc_scene_motion_scanout_timing(scene,&data,&size)||size!=6464)return 0;
 memcpy(header,data,sizeof(header));
 uint64_t expected[8]={1,si[0],si[1],160,5,16777216,1,0};
 if(memcmp(header,expected,sizeof(header)))return 0;
 memcpy(&last,(const unsigned char*)data+64+159*40,8);
 /* Only after the newest complete scanout, at most two original frames. */
 if(!(target>(double)last&&target-(double)last<=2.0*280896.0)||
    !nf_pc_indexed_history_select_reference(h,(double)last,verified)||
    verified[0]!=epoch||verified[1]!=generation||verified[3]!=hi[3]-1||
    verified[7]!=last)return 0;
 memcpy(proof,verified,sizeof(verified));
 bounded_endpoint_uses++;
 if(target-(double)last>bounded_endpoint_max_age)bounded_endpoint_max_age=target-(double)last;
 return 1;
}
