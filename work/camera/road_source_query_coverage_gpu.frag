#version 450 compatibility
uniform isampler2D coverageCache;
layout(location=0) out ivec4 resultUV;
void main(){
 dvec2 q=dvec2(gl_FragCoord.xy)-.5+QUERY_OFFSET;resultUV=ivec4(-77);
 if(q.x<=-1||q.x>=240||q.y<=-1||q.y>=160)return;
 ivec2 cell=ivec2(floor(q));dvec2 f=q-dvec2(cell),result=dvec2(0),anchor=dvec2(0);bool anchored=false;double coverage=0;
 for(int dy=0;dy<2;dy++)for(int dx=0;dx<2;dx++){
  double weight=(dx!=0?f.x:1-f.x)*(dy!=0?f.y:1-f.y);if(weight==0)continue;
  if(cell.x+dx<0||cell.x+dx>=240||cell.y+dy<0||cell.y+dy>=160)continue;ivec2 v=texelFetch(coverageCache,cell+ivec2(dx,dy),0).rg;if(v.x<0||v.y<0)continue;if(!anchored){anchor=dvec2(v);anchored=true;}result+=weight*(dvec2(v)-anchor);coverage+=weight;
 }
 if(coverage<=0)return;resultUV=ivec4(ivec2(roundEven((anchor+result/coverage)*65536)),int(roundEven(coverage*65536)),1);
}
