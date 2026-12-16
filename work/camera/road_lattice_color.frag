#version 450 compatibility
#extension GL_ARB_gpu_shader_int64 : require
uniform usampler2D reciprocalTable;
// Two vectors per native source vertex: X,Y,Q,U followed by V.
uniform dvec4 sourceRing[128];
uniform int sourceCount;
uniform isampler2D cases;
uniform double scanPosition;
layout(location=0) out ivec2 resultUV;
uniform usampler2D indexedTexture;
uniform usampler2D displayPalettes;
uniform int sourceBottom;
uniform int sourceTop;
uniform int normalizeU;
uniform int normalizeV;
dvec4 workingRing[128];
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
  int j=(i+1)%sourceCount;dvec4 a=workingRing[i*2],b=workingRing[j*2];double av=workingRing[i*2+1].x,bv=workingRing[j*2+1].x;
  if(a.y>b.y){dvec4 swap=a;a=b;b=swap;double t=av;av=bv;bv=t;}
  edgeRows[i]=dvec2(a.y,b.y);edgeStarts[i]=dvec4(a.x,a.w,av,a.z);edgeEnds[i]=dvec4(b.x,b.w,bv,b.z);edgeSlopes[i]=dvec4(0);
  double height=b.y-a.y;if(height==0)continue;if(height<0||height>=32767)return false;
  for(int k=0;k<4;k++){double difference=edgeEnds[i][k]-edgeStarts[i][k];if(difference< -2147483648.0||difference>=2147483647.0)return false;edgeSlopes[i][k]=continuousSlope(height,difference,k==0);}
 }
 return true;
}
bool sourceSpan(double scan,out dvec4 left,out dvec4 right){
 left=dvec4(1e30,0,0,0);right=dvec4(-1e30,0,0,0);int edgeCount=0;
 for(int i=0;i<sourceCount;i++){
  if(scan<edgeRows[i].x||scan>=edgeRows[i].y)continue;
  double height=edgeRows[i].y-edgeRows[i].x,dy=scan-edgeRows[i].x;
  dvec4 start=edgeStarts[i],end=edgeEnds[i],slope=edgeSlopes[i],value=start+slope*dy;double remaining=edgeRows[i].y-scan;
  if(remaining<1){double weight=height<1?dy/height:1-remaining;value+=weight*(end-start-slope*height);}
  if(value.x<left.x)left=value;if(value.x>right.x)right=value;edgeCount++;
 }
 return edgeCount>=2&&right.x>left.x;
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

ivec2 sourceCoordinate(int destination){
 double top=160;for(int i=0;i<sourceCount;i++)top=min(top,workingRing[i*2].y);
 int scan=int(max(double(sourceTop),top));bool doubled=false;ivec2 result=ivec2(-1);
 while(scan<=sourceBottom){
  dvec4 a,b;if(sourceSpan(double(scan),a,b)){
   if(a.w>49152)doubled=true;
   int start=int(floor(a.x/2)*2),width=int(floor((b.x-a.x)/2)+2),winningPair=-1;
   for(int duplicate=0;duplicate<(doubled?2:1);duplicate++){
    int x=destination-(scan+duplicate)*240;
    if(x<start||x>=start+width*2)continue;
    int pair=(x-start)/2;
    if(pair>=winningPair){winningPair=pair;result=ivec2(scan,x);}
   }
  }
  scan+=doubled?2:1;
 }
 return result;
}
dvec2 sampleUV(dvec4 a,dvec4 b,double width,double pair){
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
 int destination=texelFetch(cases,ivec2(0,int(gl_FragCoord.x)),0).x;
 int fractionalVertices[12],dimensions=0;
 for(int i=0;i<sourceCount;i++)if(sourceRing[i*2].y!=floor(sourceRing[i*2].y)){
  if(dimensions>=12){resultUV=ivec2(-88);return;}fractionalVertices[dimensions++]=i;
 }
 dvec3 rgb=dvec3(0);double alpha=0;
 for(int mask=0;mask<(1<<dimensions);mask++){
  for(int i=0;i<sourceCount*2;i++)workingRing[i]=sourceRing[i];
  double weight=1;
  for(int k=0;k<dimensions;k++){
   int i=fractionalVertices[k]*2,bit=(mask>>k)&1;double y=sourceRing[i].y,t=y-floor(y);
   workingRing[i].y=floor(y)+bit;weight*=bit!=0?t:1-t;
  }
  if(weight==0)continue;
  if(!prepareEdges()){resultUV=ivec2(-77);return;}
  ivec2 query=sourceCoordinate(destination);if(query.x<0)continue;
  dvec4 a,b;if(!sourceSpan(double(query.x),a,b)){resultUV=ivec2(-77);return;}
  double start=floor(a.x/2)*2,width=floor((b.x-a.x)/2)+2,pair=floor((double(query.y)-start)/2);
  if(pair<0||pair>=width){resultUV=ivec2(-77);return;}
  dvec2 uv=sampleUV(a,b,width,pair);ivec2 size=textureSize(indexedTexture,0);
  int x=2*int(floor(uv.x/(65536.0*normalizeU)*double(size.x/2)))+((query.y%2+2)%2);
  int y=int(floor(uv.y/(65536.0*normalizeV)*double(size.y)));
  uint index=texelFetch(indexedTexture,ivec2((x%size.x+size.x)%size.x,(y%size.y+size.y)%size.y),0).r;
  uint color=texelFetch(displayPalettes,ivec2(int(index),destination/240),0).r;
  for(int k=0;k<3;k++){uint c=(color>>(k*5))&31u;rgb[k]+=weight*double((c<<3)|(c>>2));}
  alpha+=weight;
 }
 ivec3 rounded=ivec3(roundEven(rgb));resultUV=ivec2(rounded.x|(rounded.y<<8)|(rounded.z<<16),int(roundEven(alpha*65536)));
}

