#version 450 compatibility
#extension GL_ARB_gpu_shader_int64 : require
uniform ivec3 edgeA;
uniform ivec3 edgeB;
uniform uint pairWidth;
uniform uint pairPosition;
uniform usampler2D reciprocalTable;
uint reciprocal(int index){return texelFetch(reciprocalTable,ivec2(index%256,index/256),0).r;}
layout(location=0) out ivec2 resultUV;
int unproject(int q,int value){
 uint product=reciprocal(q>>4)*uint(value>>8);
 return int(product)>>4;
}
void main(){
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
 resultUV=result;
}
