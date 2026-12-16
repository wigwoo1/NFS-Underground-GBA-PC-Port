#version 450 compatibility
#extension GL_ARB_gpu_shader_int64 : require
uniform usampler2D reciprocalTable;
// Two vectors per native source vertex: X,Y,Q,U followed by V.
uniform dvec4 sourceRing[128];
uniform int sourceCount;
uniform isampler2D cases;
uniform double scanPosition;
layout(location=0) out uvec4 resultSpan;
uint reciprocal(int i){return texelFetch(reciprocalTable,ivec2(i%256,i/256),0).r;}
double integerSlope(int height,int difference,bool x){
 if(x)return double(int((reciprocal(height)>>8)*uint(difference)))/65536;
 return double(int(uint((int64_t(difference)*int64_t(reciprocal(height)))>>24)));
}
double continuousSlope(double height,double difference,bool x){
 int h=int(floor(height)),d=int(floor(difference));double th=height-h,td=difference-d;
 double first=integerSlope(h,d,x)+(integerSlope(h,d+1,x)-integerSlope(h,d,x))*td;
 if(th!=0){double last=integerSlope(h+1,d,x)+(integerSlope(h+1,d+1,x)-integerSlope(h+1,d,x))*td;first+=(last-first)*th;}
 return first;
}
dvec4 edgeStarts[64],edgeEnds[64],edgeSlopes[64];dvec2 edgeRows[64];
bool prepareEdges(){
 if(sourceCount<3||sourceCount>64)return false;
 for(int i=0;i<sourceCount;i++){
  int j=(i+1)%sourceCount;dvec4 a=sourceRing[i*2],b=sourceRing[j*2];double av=sourceRing[i*2+1].x,bv=sourceRing[j*2+1].x;
  if(a.y>b.y){dvec4 swap=a;a=b;b=swap;double t=av;av=bv;bv=t;}
  edgeRows[i]=dvec2(a.y,b.y);edgeStarts[i]=dvec4(a.x,a.w,av,a.z);edgeEnds[i]=dvec4(b.x,b.w,bv,b.z);edgeSlopes[i]=dvec4(0);
  double height=b.y-a.y;if(height==0)continue;if(height<0||height>=32767)return false;
  for(int k=0;k<4;k++){double difference=edgeEnds[i][k]-edgeStarts[i][k];if(difference< -2147483648.0||difference>=2147483647.0)return false;edgeSlopes[i][k]=continuousSlope(height,difference,k==0);}
 }
 return true;
}
bool sourceSpanCore(double scan,out dvec4 left,out dvec4 right,bool limit){
 left=dvec4(1e30,0,0,0);right=dvec4(-1e30,0,0,0);int edgeCount=0;
 for(int i=0;i<sourceCount;i++){
  if(scan<edgeRows[i].x||scan>=edgeRows[i].y)continue;
  double height=edgeRows[i].y-edgeRows[i].x,dy=scan-edgeRows[i].x;
  dvec4 start=edgeStarts[i],end=edgeEnds[i],slope=edgeSlopes[i],value=start+slope*dy;double remaining=edgeRows[i].y-scan;
  if(remaining<1){double weight=height<1?dy/height:1-remaining;value+=weight*(end-start-slope*height);}
  if(value.x<left.x)left=value;if(value.x>right.x)right=value;edgeCount++;
 }
 return edgeCount>=2&&(limit?right.x>=left.x:right.x>left.x);
}
double below(double x){uvec2 bits=unpackDouble2x32(x);if(bits.x==0u)bits.y--;bits.x--;return packDouble2x32(bits);}
bool paddingAt(double scan,dvec4 qleft,dvec4 qright,out dvec2 padding){
 if(scan==floor(scan)){padding=dvec2(2*floor(qleft.x/2),floor((qright.x-qleft.x)/2)+2);return true;}
 double lo=floor(scan),hi=lo+1;
 for(int i=0;i<sourceCount;i++){double y=sourceRing[i*2].y;if(y<=scan&&y>lo)lo=y;if(y>scan&&y<hi)hi=y;}
 bool horizontal=false;for(int i=0;i<sourceCount;i++)if(sourceRing[i*2].y==hi&&sourceRing[((i+1)%sourceCount)*2].y==hi)horizontal=true;
 dvec4 a,b,c,d;if(hi<=lo||!sourceSpanCore(lo,a,b,true))return false;
 if(horizontal||!sourceSpanCore(hi,c,d,true)){if(!sourceSpanCore(below(hi),c,d,true))return false;}
 double t=(scan-lo)/(hi-lo),ra=2*floor(a.x/2)-a.x,rb=2*floor(c.x/2)-c.x;
 padding=dvec2(qleft.x+ra+(rb-ra)*t,(floor((b.x-a.x)/2)+2)+(floor((d.x-c.x)/2)-floor((b.x-a.x)/2))*t);return padding.y>=1&&padding.y<=32767;
}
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

dvec2 sampleUVAt(dvec4 a,dvec4 b,double width,double pair){
 double values[8]=double[8](a.y,a.z,a.w,b.y,b.z,b.w,width,pair);int base[8];double fraction[8];
 for(int k=0;k<8;k++){base[k]=int(floor(values[k]));fraction[k]=values[k]-base[k];}
 bool integerCase=true;for(int k=0;k<8;k++)if(fraction[k]!=0)integerCase=false;
 dvec2 result=dvec2(0);
 if(integerCase)result=dvec2(integerUV(ivec3(base[0],base[1],base[2]),ivec3(base[3],base[4],base[5]),uint(base[6]),uint(base[7])));
 else for(uint mask=0u;mask<256u;mask++){
  double weight=1;int corner[8];
  for(uint k=0u;k<8u;k++){uint bit=(mask>>k)&1u;weight*=bit!=0u?fraction[k]:1-fraction[k];corner[k]=base[k]+int(bit);}
  if(weight==0)continue;
  ivec3 left=ivec3(corner[0],corner[1],corner[2]),right=ivec3(corner[3],corner[4],corner[5]);uint width=uint(corner[6]),pair=uint(corner[7]);dvec2 sampleUV;
  if(pair<width)sampleUV=dvec2(integerUV(left,right,width,pair));
  else{dvec2 last=dvec2(integerUV(left,right,width,width-1u));sampleUV=width>1u?2*last-dvec2(integerUV(left,right,width,width-2u)):last;}
  result+=weight*sampleUV;
 }
 return result;
}
void main(){
 double scan=double(gl_FragCoord.y)/13.5;dvec4 a=dvec4(-77),b=dvec4(-77);dvec2 padding=dvec2(-77);bool valid=prepareEdges()&&sourceSpanCore(scan,a,b,false);if(valid)valid=paddingAt(scan,a,b,padding);
 int column=int(gl_FragCoord.x);dvec2 pair;
 if(!valid)pair=dvec2(-77);else if(column==4)pair=padding;else if(column==5){
 double relative=min(20.25,2*padding.y-.25),base=floor(relative),fraction=relative-base;
 double coordinate=min(floor(base/2)+(floor((base+1)/2)-floor(base/2))*fraction,padding.y-1);
 pair=sampleUVAt(a,b,padding.y,coordinate);
 }else{dvec4 v=column<2?a:b;pair=column%2==0?v.xy:v.zw;}
 resultSpan=uvec4(unpackDouble2x32(pair.x),unpackDouble2x32(pair.y));
}
