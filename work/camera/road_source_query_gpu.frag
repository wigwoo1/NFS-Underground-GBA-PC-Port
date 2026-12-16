#version 450 compatibility
uniform isampler2D coverageCache;
layout(location=0) out ivec2 resultUV;
void main(){
 dvec2 q=dvec2(gl_FragCoord.xy)-.5+QUERY_OFFSET;resultUV=ivec2(-77);
 if(q.x<0||q.x>239||q.y<0||q.y>159)return;
 ivec2 cell=ivec2(floor(q));dvec2 f=q-dvec2(cell),result=dvec2(0);
 for(int dy=0;dy<2;dy++)for(int dx=0;dx<2;dx++){
  double weight=(dx!=0?f.x:1-f.x)*(dy!=0?f.y:1-f.y);if(weight==0)continue;
  ivec2 v=texelFetch(coverageCache,cell+ivec2(dx,dy),0).rg;if(v.x<0||v.y<0)return;result+=weight*dvec2(v);
 }
 resultUV=ivec2(roundEven(result*65536));
}
