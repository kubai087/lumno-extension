// Shoreline, wet sand, underwater light and wave foam from the Tideline study.
export const TIDELINE_FRAGMENT_SHADER = `
precision highp float;
uniform vec2 res;
uniform float seconds, tide, sunX, sunY, sunStrength, ambientDay;
uniform vec3 sky, middle, horizon, farSea, shallows, wetSand, drySand, sunlight;
uniform sampler2D grain;
const float H=.555;
float noise(vec2 p){return texture2D(grain,p/256.).r;}
float cubicNoise(vec2 p){vec2 f=fract(p);return noise(floor(p)+.5+f*f*(3.-2.*f));}
float terrain(vec2 p){return .51*cubicNoise(p)+.30*cubicNoise(p*2.07+29.)+.19*cubicNoise(p*4.12-41.);}
float coast(float x,float t){
  float swash=sin(t*.67+1.5*x+.48*sin(8.*x))+.27*sin(t*1.34+3.*x+.9);
  return .964-.178*x+.017*sin(5.*x+.45)+.030*tide+.016*swash;
}
vec3 skyAt(vec2 uv){
  float height=clamp((H-uv.y)/H,0.,1.);
  vec3 c=mix(horizon,middle,smoothstep(.01,.47,height));
  c=mix(c,sky,smoothstep(.25,1.,height));
  vec2 p=vec2(uv.x*4.,uv.y*25.);
  float haze=terrain(p+.38*terrain(p*1.9));
  c+=.032*(haze-.48)*(1.-smoothstep(.45,.9,height));
  vec2 delta=(uv-vec2(sunX,sunY))*vec2(res.x/res.y,1.);
  float dist=length(delta);
  c=mix(c,sunlight,.35*sunStrength*exp(-dist*7.));
  c=mix(c,mix(sunlight,vec3(1.,.97,.86),.73),sunStrength*(1.-smoothstep(.010,.0125,dist)));
  return c;
}
void main(){
  vec2 uv=vec2(gl_FragCoord.x/res.x,1.-gl_FragCoord.y/res.y);
  float aspect=res.x/res.y,depth=max(.0001,uv.y-H);
  vec3 c=skyAt(uv);
  if(uv.y>=H){
    vec2 pos=vec2((uv.x-.5)*aspect/max(depth,.006),1./max(depth,.006));
    vec2 p=pos*vec2(5.,6.);
    float distant=smoothstep(.002,.055,depth);
    float swell=sin(p.y*1.7+.8*p.x+3.8*cubicNoise(p*.37)+seconds*1.05);
    float ripple=sin(p.y*4.8-.62*p.x+4.2*cubicNoise(p*.91)-seconds*1.44);
    float textureWave=cubicNoise(p*vec2(1.1,3.3)+vec2(seconds*.16,-seconds*.37));
    float facet=.50*swell+.27*ripple+.60*(textureWave-.5);
    float crossSlope=.09*sin(p.x*.9+p.y*.26+seconds*.51)+.16*(cubicNoise(p*.63+seconds*.12)-.5);
    float perspective=smoothstep(.0,.39,depth);
    vec3 ocean=mix(farSea,shallows,perspective)+distant*(mix(.018,.065,ambientDay)*facet+.024*ambientDay*(textureWave-.5));
    float across=(uv.x-sunX)*aspect;
    float width=.014+.26*depth;
    float reflectionDistance=(across+depth*crossSlope*1.8)/width;
    float path=exp(-.5*reflectionDistance*reflectionDistance);
    float glint=smoothstep(.41,.82,facet+.22*crossSlope);
    ocean=mix(ocean,mix(sunlight,vec3(1.,.93,.74),.39),sunStrength*path*mix(.30,.08+.89*glint,distant));
    ocean=mix(ocean,horizon,.39*exp(-depth*83.));
    float edge=coast(uv.x,seconds),water=edge-uv.y;
    // Re-evaluate recent run-up at this patch of sand. Its reflection persists while the wave drains.
    float film=0.;
    for(int k=0;k<14;k++){
      float age=float(k)*.48;
      film=max(film,exp(-age*.245)*smoothstep(-.003,.004,coast(uv.x,seconds-age)-uv.y));
    }
    vec2 material=uv*vec2(aspect,1.);
    float sandTexture=terrain(material*220.)-.5;
    float sandGrain=noise(gl_FragCoord.xy+.5)-.5;
    vec3 sand=mix(drySand,wetSand,.78*exp(-max(0.,uv.y-edge)*22.));
    sand+=(sandTexture*.078+sandGrain*.031);
    vec3 mirror=mix(middle,horizon,.62);
    sand=mix(sand,mix(wetSand*.70,mirror,.55),film*.86);
    float sandReflection=across/.12;
    sand+=sunStrength*film*.26*exp(-sandReflection*sandReflection)*sunlight;
    // The upper edge of the swash reaches the scallop only around high tide.
    float shellY=.831;
    float contact=smoothstep(-.006,.008,coast(.887,seconds)-shellY);
    float angle=.19*contact*sin(seconds*2.4);
    vec2 shell=material-vec2(.887*aspect,shellY+.0012*contact);
    shell=mat2(cos(angle),-sin(angle),sin(angle),cos(angle))*shell;
    shell*=vec2(130.,215.)/clamp(aspect,.65,1.5);
    float shellMask=1.-smoothstep(.81,1.,length(shell)+.05*sin(atan(shell.y,shell.x)*11.));
    sand=mix(sand,mix(wetSand,sunlight,.62)+.025*cos(atan(shell.x,1.2+shell.y)*23.),shellMask);
    float cover=water-.005*shellMask;
    // Refracted sandy bed and shifting fine caustics appear beneath the shallows.
    float clarity=(1.-smoothstep(.014,.145,water))*smoothstep(.0,.09,depth);
    vec2 bent=material+vec2(crossSlope,facet)*.008;
    float bed=sin(bent.y*400.+5.*terrain(bent*36.)+bent.x*31.);
    float caustic=pow(1.-abs(sin(bent.y*190.+3.2*sin(bent.x*43.+seconds*.38)+seconds*.48)),6.);
    vec3 sandyWater=mix(wetSand,shallows,.63)+(ambientDay*(.021*bed+.065*caustic))*(.3+.7*sunStrength);
    ocean=mix(ocean,sandyWater,clarity*.54);
    float opacity=smoothstep(-.0008,.017,cover);
    c=mix(sand,ocean,opacity);
    // Flecks of aerated water at the front, torn apart by the retreat.
    float irregular=terrain(material*vec2(145.,300.)+vec2(seconds*.30,seconds*-.73));
    float front=abs(cover+.005*(irregular-.5));
    float foam=(1.-smoothstep(.0005,.0048,front))*smoothstep(.30,.62,irregular);
    float lace=(1.-smoothstep(.018,.09,abs(irregular-.54)))*exp(-abs(cover-.006)*190.);
    float froth=smoothstep(.44,.68,irregular)*(1.-smoothstep(.001,.022,abs(cover-.011)));
    vec3 foamColor=mix(horizon,vec3(.95,.99,.98),.27+.50*sunStrength);
    c=mix(c,foamColor,clamp((.20+.62*ambientDay)*foam+ambientDay*(.32*lace+.25*froth),0.,.90));
    c=mix(skyAt(vec2(uv.x,H)),c,smoothstep(0.,1.6/res.y,depth));
  }
  gl_FragColor=vec4(c+(noise(gl_FragCoord.xy)-.5)*.004,1.);
}
`;
