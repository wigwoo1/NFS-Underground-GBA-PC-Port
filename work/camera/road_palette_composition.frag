#version 450 compatibility
uniform isampler2D cases;
uniform usampler2D reciprocalTable;
layout(location=0) out ivec2 resultColor;
void main(){
 int query=int(gl_FragCoord.x);ivec4 addresses=texelFetch(cases,ivec2(0,query),0),weights=texelFetch(cases,ivec2(1,query),0);dvec3 color=dvec3(0);int alpha=0;
 for(int i=0;i<4;i++){
  if(weights[i]==0)continue;
  uint word=texelFetch(reciprocalTable,ivec2(addresses[i]%256,addresses[i]/256),0).r;
  uvec3 component=uvec3(word&31u,(word>>5u)&31u,(word>>10u)&31u);component=(component<<3u)|(component>>2u);
  color+=dvec3(component)*double(weights[i])/65536.0;alpha+=weights[i];
 }
 ivec3 rgb=ivec3(roundEven(color));resultColor=ivec2(rgb.x|(rgb.y<<8)|(rgb.z<<16),alpha);
}
