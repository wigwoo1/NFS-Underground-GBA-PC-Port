// D3D native HUD effect translation. Texture planes are top-down.
cbuffer Hud : register(b0) {
 float4 backdropColor,effectParameters,firstTargets,secondTargets,coefficients;
 int ownedTextEnabled; float3 padding;
};
Texture2D candidateColor:register(t0);
Texture2D candidateMetadata:register(t1);
Texture2D nativeBackground:register(t2);
Texture2D ownedText:register(t3);
float3 variant(float3 c,float bit,float4 parameters){
 if(parameters.x<1.5||bit<0.5)return c;
 float y=coefficients.z;
 if(parameters.x<2.5)return c+floor((255.0-c)*y/16.0);
 float3 dark=floor(c*(16.0-y)/16.0);
 dark.r=c.r-floor(c.r*y/16.0);return dark;
}
float4 pixel(float4 position:SV_POSITION):SV_TARGET {
 int2 cell=(int2)floor((position.xy-float2(300,0))/13.5);
 bool inGrid=cell.x>=0&&cell.x<240&&cell.y>=0&&cell.y<160;
 float4 objectColor=0,metadata=0;
 if(inGrid){objectColor=candidateColor.Load(int3(cell,0));metadata=candidateMetadata.Load(int3(cell,0));}
 uint flags=(uint)floor(metadata.b*255.0+0.5);
 bool prepared=flags>=128;
 uint control=prepared?(flags&63):63;
 float effects=(control>>5)&1,backdropEffects=prepared?((flags>>6)&1):1;
 float4 parameters=float4(effects>0.5?effectParameters.x:0,floor(metadata.g*255+0.5),floor(metadata.r*255+0.5),effectParameters.w);
 objectColor.rgb*=255;
 float4 backgroundColor=nativeBackground.Load(int3((int2)position.xy,0));backgroundColor.rgb*=255;
 if(ownedTextEnabled!=0&&inGrid){float4 textColor=ownedText.Load(int3(cell,0));if(textColor.a>0.5)backgroundColor=float4(textColor.rgb*255,1);}
 backgroundColor.a*=((control>>2)&1);if(((control>>4)&1)==0)objectColor.a=0;
 bool hasObj=objectColor.a>0.5,hasBg=backgroundColor.a>0.5;
 bool front=hasObj&&(!hasBg||parameters.z<=parameters.w),semi=front&&parameters.y>0.5;
 float3 o=floor(objectColor.rgb+0.5),b=floor(backgroundColor.rgb+0.5),d=floor(backdropColor.rgb+0.5);
 b=variant(b,firstTargets.y,parameters);d=variant(d,firstTargets.z,parameters);
 if(parameters.y<0.5&&!prepared)o=variant(o,firstTargets.x,parameters);
 float3 top,under;float first,second;bool pair;
 if(front){top=o;under=hasBg?b:d;first=firstTargets.x;second=hasBg?secondTargets.y:secondTargets.z;pair=true;}
 else if(hasBg){top=b;under=hasObj?o:d;first=firstTargets.y;second=hasObj?secondTargets.x:secondTargets.z;pair=true;}
 else{top=d;under=d;first=firstTargets.z;second=0;pair=false;}
 bool mixColor=pair&&second>0.5&&(semi||(parameters.x>0.5&&parameters.x<1.5&&first>0.5));
 if(semi&&!mixColor&&parameters.x>1.5&&(secondTargets.y>0.5||secondTargets.z>0.5||(!prepared&&firstTargets.x>0.5)))top=variant(top,1,parameters);
 if(mixColor)top=min(float3(255,255,255),floor((top*coefficients.x+under*coefficients.y)/16));
 if(!hasObj&&!hasBg&&effectParameters.x>1.5&&firstTargets.z>0.5&&effects!=backdropEffects){parameters.x=effectParameters.x;top=variant(floor(backdropColor.rgb+0.5),backdropEffects,parameters);}
 bool textReplaced=false;
 if(ownedTextEnabled!=0&&inGrid)textReplaced=ownedText.Load(int3(cell,0)).a>0.5;
 bool unmodifiedBackground=!front&&hasBg&&!mixColor&&!textReplaced&&(parameters.x<1.5||firstTargets.y<0.5||coefficients.z==0);
 if(unmodifiedBackground)discard;
 return float4(0,0,0,0);
}
