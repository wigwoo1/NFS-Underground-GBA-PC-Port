#version 450 compatibility
uniform isampler2D cases;
layout(location=0) out ivec2 resultUV;
bool pairQuery(double width,double relative,out double pair){
 if(isnan(width)||isinf(width)||isnan(relative)||isinf(relative)||width<1||width>32767||relative<0||relative>=2*width)return false;
 double base=floor(relative),fraction=relative-base;
 pair=min(floor(base/2)+(floor((base+1)/2)-floor(base/2))*fraction,width-1);return true;
}
void main(){
 int i=int(gl_FragCoord.x);ivec4 a=texelFetch(cases,ivec2(0,i),0),b=texelFetch(cases,ivec2(1,i),0);
 double width=double(a.x)+double(a.z)/65536,relative=double(a.y)+double(a.w)/65536,pair;
 if(!pairQuery(width,relative,pair)){resultUV=ivec2(-77);return;}
 resultUV=ivec2(int(roundEven(pair*65536)),1);
}
