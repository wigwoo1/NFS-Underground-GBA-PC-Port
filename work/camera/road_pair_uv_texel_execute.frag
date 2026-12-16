#version 450 compatibility
#extension GL_ARB_gpu_shader_int64 : require
uniform isampler2D cases;
uniform sampler2D caseFractions;
uniform usampler2D reciprocalTable;
uint reciprocal(int index){return texelFetch(reciprocalTable,ivec2(index%256,index/256),0).r;}
layout(location=0) out ivec2 resultUV;
int unproject(int q,int value){
 uint product=reciprocal(q>>4)*uint(value>>8);
 return int(product)>>4;
}
ivec2 integerUV(ivec3 edgeA,ivec3 edgeB,uint pairWidth,uint pairPosition){
 uint inverse=reciprocal(int(pairWidth))>>8;
 ivec2 result;
 if(pairWidth<=32u){
  for(int k=0;k<2;k++){
   int left=unproject(edgeA.z,edgeA[k]),right=unproject(edgeB.z,edgeB[k]);
   int difference=int(uint(right)-uint(left));
   int step=int(uint(difference>>8)*inverse)>>8;
   result[k]=int(uint(left)+pairPosition*uint(step));
  }
 }else{
  uint block=pairPosition/16u,within=pairPosition%16u;
  int dq=int(uint(int64_t(int(uint(edgeB.z)-uint(edgeA.z)))*int64_t(inverse)>>12));
  for(int k=0;k<2;k++){
   int difference=int(uint(edgeB[k])-uint(edgeA[k]));
   int step=int(uint(difference>>8)*inverse)>>4;
   int first=unproject(int(uint(edgeA.z)+block*uint(dq)),int(uint(edgeA[k])+block*uint(step)));
   int last=unproject(int(uint(edgeA.z)+(block+1u)*uint(dq)),int(uint(edgeA[k])+(block+1u)*uint(step)));
   result[k]=int(uint(first)+within*uint(int(uint(last)-uint(first))>>4));
  }
 }
 return result;
}

void main(){
 int index=int(gl_FragCoord.x);ivec4 a=texelFetch(cases,ivec2(0,index),0),b=texelFetch(cases,ivec2(1,index),0);
 int base[8]=int[8](a.x,a.y,a.z,b.x,b.y,b.z,a.w,b.w);
 dvec4 f0=dvec4(texelFetch(caseFractions,ivec2(0,index),0)),f1=dvec4(texelFetch(caseFractions,ivec2(1,index),0));
 double fraction[8]=double[8](f0.x,f0.y,f0.z,f0.w,f1.x,f1.y,f1.z,f1.w);
 dvec2 result=dvec2(0);
 for(uint mask=0u;mask<256u;mask++){
  double weight=1;int corner[8];
  for(uint k=0u;k<8u;k++){uint bit=(mask>>k)&1u;weight*=bit!=0u?fraction[k]:1-fraction[k];corner[k]=base[k]+int(bit);}
  if(weight==0)continue;
  ivec3 left=ivec3(corner[0],corner[1],corner[2]),right=ivec3(corner[3],corner[4],corner[5]);uint width=uint(corner[6]),pair=uint(corner[7]);dvec2 sampleUV;
  if(pair<width)sampleUV=dvec2(integerUV(left,right,width,pair));
  else{dvec2 last=dvec2(integerUV(left,right,width,width-1u));sampleUV=width>1u?2*last-dvec2(integerUV(left,right,width,width-2u)):last;}
  result+=weight*sampleUV;
 }
 int tx=int(2*floor(result.x/65536))+index%2,ty=int(floor(result.y/32768));
 resultUV=ivec2((tx%256+256)%256,(ty%128+128)%128);
}
