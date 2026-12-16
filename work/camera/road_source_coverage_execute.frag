#version 450 compatibility
#extension GL_ARB_gpu_shader_int64 : require
uniform usampler2D reciprocalTable;
// Two vectors per native source vertex: X,Y,Q,U followed by V.
uniform dvec4 sourceRing[128];
uniform int sourceCount;
uniform isampler2D cases;
uniform double scanPosition;
layout(location=0) out ivec2 resultUV;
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
bool sourceSpan(double scan,out dvec4 left,out dvec4 right){
 left=dvec4(1e30,0,0,0);right=dvec4(-1e30,0,0,0);int edgeCount=0;
 if(sourceCount<3||sourceCount>64)return false;
 for(int i=0;i<sourceCount;i++){
  int j=(i+1)%sourceCount;dvec4 a=sourceRing[i*2],b=sourceRing[j*2];double av=sourceRing[i*2+1].x,bv=sourceRing[j*2+1].x;
  if(a.y>b.y){dvec4 swap=a;a=b;b=swap;double t=av;av=bv;bv=t;}
  if(scan<a.y||scan>=b.y)continue;
  double height=b.y-a.y;if(height<=0||height>=32767)return false;
  dvec4 start=dvec4(a.x,a.w,av,a.z),end=dvec4(b.x,b.w,bv,b.z),slope;
  for(int k=0;k<4;k++){
   double difference=end[k]-start[k];if(difference< -2147483648.0||difference>=2147483647.0)return false;
   slope[k]=continuousSlope(height,difference,k==0);
  }
  double dy=scan-a.y;dvec4 value=start+slope*dy;double remaining=b.y-scan;
  if(remaining<1){double weight=height<1?dy/height:1-remaining;value+=weight*(end-start-slope*height);}
  if(value.x<left.x)left=value;if(value.x>right.x)right=value;edgeCount++;
 }
 return edgeCount>=2&&right.x>left.x;
}

void main(){
 int destination=texelFetch(cases,ivec2(0,int(gl_FragCoord.x)),0).x;
 double top=160;for(int i=0;i<sourceCount;i++)top=min(top,sourceRing[i*2].y);
 int scan=int(max(0.0,top));bool doubled=false;ivec2 result=ivec2(-1);
 while(scan<=160){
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
 resultUV=result;
}
