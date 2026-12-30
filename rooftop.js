import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LightProbeGridWebGL } from 'three/addons/lighting/LightProbeGridWebGL.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { arcRadius } from './score.js?v=67';

// The three shoreline views overlap at their edges. Reuse the same projection for glass and probes.
const bay = `
  uniform sampler2D city, harbor, islands, globe, atmosphere, statue;
  uniform vec2 beacon;
  vec3 bayColor(vec3 d, float bias) {
    vec2 axis = vec2(sin(.61),-cos(.61));
    float forward = dot(d.xz,axis);
    float side = dot(d.xz,vec2(-axis.y,axis.x));
    float front = atan(side,forward);
    float back = atan(-side,-forward);
    float elevation = asin(clamp(d.y,-1.,1.));
    float h = elevation-.08;
    // Stagger the join between the ridge, middle distance and foreground.
    float angle = abs(front);
    float shore = h - .018*(1.-smoothstep(1.,2.1,angle));
    float seam = front>0. ? 1.01-.032*smoothstep(-.02,.04,h)+.026*smoothstep(.06,.068,-h)-.059*smoothstep(.11,.13,-h)
                          : 1.007-.044*smoothstep(.092,.099,-h);
    float water = 1.-smoothstep(.005,.016,abs(h+(front>0. ? .033 : .014)));
    float width = .008+.021*smoothstep(-.03,.01,h)+.023*water;
    float join = smoothstep(seam-width,seam+width,angle);
    vec3 color = vec3(0.);
    if (h<.15) {
      vec2 cityUV = vec2(.5+front*.47746,.424+1.082*h);
      vec3 landmark = texture2D(city,cityUV,bias).rgb;
      // Register the portrait to the face and raised arm on the city plate.
      vec2 portrait = vec2(.524+3.76*front,.713+3.76*h);
      vec2 margin = min(portrait,1.-portrait);
      if (min(margin.x,margin.y)>0.) {
        vec2 fade = smoothstep(vec2(0.),vec2(.12,.14),margin);
        landmark = mix(landmark,texture2D(statue,portrait,bias).rgb,fade.x*fade.y);
      }
      vec2 portUV = vec2(.995+back*.454,.641+1.65*shore);
      float offset = .019*smoothstep(0.,.032,-h)*(1.-smoothstep(1.,1.55,angle));
      vec2 islandUV = vec2(.005+back*.454,.702+1.65*shore+offset);
      vec3 port = texture2D(harbor,portUV,bias).rgb;
      vec3 district = texture2D(islands,islandUV,bias).rgb;
      float blend = .011+.095*smoothstep(-.118,-.06,h);
      vec3 coast = mix(port,district,smoothstep(-blend,blend,back));
      float haze = .27*(1.-smoothstep(1.,1.32,angle))*smoothstep(-.13,.02,h);
      coast = mix(coast,vec3(.56,.71,.88),haze);
      color = mix(landmark,coast,join);
      // Blend large-scale colour over a wider arc than the building detail.
      if (angle>.84 && angle<1.16) {
        float lod = 4.6-2.5*water;
        vec3 base = textureLod(city,cityUV,lod).rgb;
        vec3 other = front>0. ? textureLod(harbor,portUV,lod).rgb : textureLod(islands,islandUV,lod).rgb;
        other = mix(other,vec3(.56,.71,.88),haze);
        float wide = smoothstep(.84,1.16,angle);
        vec3 tone = max(vec3(0.),sqrt(color)+(wide-join)*(sqrt(other)-sqrt(base)));
        color = tone*tone;
      }
    }
    if (h>.01) {
      // Equidistant fisheye: radial distance is proportional to zenith angle.
      vec2 azimuth = vec2(d.x,-d.z)/max(.0001,length(d.xz));
      vec2 uv = .5 + mat2(.77,.638,-.638,.77)*azimuth*(.5-elevation*.31831);
      vec3 sky = texture2D(atmosphere,uv,bias).rgb;
      sky = mix(vec3(.65,.81,.96),sky,1.-exp(-6.*h));
      // Follow the two pale tower silhouettes in the 1888 x 833 city plate.
      float x = 944.+901.46*front;
      float y = 479.81-901.31*h;
      float taper = front>0. ? max(0.,(420.-y)*.18) : max(0.,(386.-y)*.34);
      float center = front>0. ? 1632.5-taper*.42 : 244.5+.035*(y-385.);
      float edge = max(abs(x-center)+taper-8.,(front>0. ? 384. : 373.)-y);
      float landmarkAir = smoothstep(.028,.06,h)*smoothstep(.17,.34,color.g);
      if (abs(front)>.48)
        landmarkAir = max(landmarkAir,smoothstep(.054,.061,h))*smoothstep(-1.,.5,edge);
      float clearAir = smoothstep(.01,.095,h)*smoothstep(.22,.55,color.g);
      float air = mix(landmarkAir,clearAir,join);
      color = mix(color,sky,max(air,smoothstep(.12,.15,h)));
      float depth = forward*cos(.625)+d.y*sin(.625);
      float up = d.y*cos(.625)-forward*sin(.625);
      vec2 globeUV = .5+vec2(side,up)*vec2(.946,.959)/max(.5,depth);
      float radius = length((globeUV-.5)/vec2(.448,.455));
      float cap = (1.-smoothstep(.984,1.,radius))*smoothstep(.105,.20,elevation);
      color = mix(color,texture2D(globe,globeUV,bias).rgb,cap);
      // Hide the far half of the inclined orbit behind the globe.
      vec2 orbit = mat2(.94,-.342,.342,.94)*(globeUV-.5);
      float arc = length(orbit/vec2(.55,.115))-1.;
      float line = 1.-smoothstep(0.,max(.0036,fwidth(arc)*2.16),abs(arc));
      if (depth>.68 && (orbit.y<0. || radius>1.)) {
        vec2 delta = orbit-beacon;
        float dist = dot(delta,delta);
        color += vec3(.49,.83,1.)*(.36*line+2.*exp(-dist*29000.)+.22*exp(-dist*1900.));
      }
    }
    return mix(vec3(.055,.15,.24),color,smoothstep(-.285,-.22,d.y));
  }`;

function skyline(bayMaps) {
  return new THREE.Mesh(new THREE.SphereGeometry(88,64,32), new THREE.ShaderMaterial({
    uniforms:{...bayMaps,probe:{value:false}}, side:THREE.BackSide, depthWrite:false,
    vertexShader:`
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix)*position,1.);
      }`,
    fragmentShader:`
      uniform bool probe;
      ${bay}
      varying vec3 direction;
      void main() {
        vec3 d = normalize(direction);
        vec3 rgb = bayColor(d,0.);
        if (probe) {
          rgb = mix(vec3(.022,.036,.065),rgb*1.85,smoothstep(-.16,.02,d.y));
          rgb += vec3(14.,13.,11.)*pow(max(dot(d,normalize(vec3(-.32,.46,-1.))),0.),72.);
          rgb += vec3(.35,1.3,2.1)*exp(-abs(d.y+.17)*62.);
        }
        gl_FragColor = vec4(rgb,1.);
        #include <colorspace_fragment>
      }`
  }));
}

function courtFloor(reflection,arcGlow) {
  const plane = new THREE.PlaneGeometry(20.8,25.6).rotateX(-Math.PI/2).translate(1.1,0,5);
  const material = new THREE.ShaderMaterial({
    uniforms:{
      mirror:{value:reflection}, outside:arcGlow, pulse:{value:-1}, triple:{value:false},
      ball:{value:new THREE.Vector3(0,50,0)}
    },
    vertexShader:`
      varying vec2 p;
      varying vec4 clip;
      void main() {
        p = position.xz;
        clip = projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position = clip;
      }`,
    fragmentShader:`
      varying vec2 p;
      varying vec4 clip;
      uniform sampler2D mirror;
      uniform vec3 ball;
      uniform float outside, pulse;
      uniform bool triple;
      float hash(vec2 q) {
        vec3 a = fract(q.xyx*vec3(.1031,.1030,.0973));
        a += dot(a,a.yzx+33.33);
        return fract((a.x+a.y)*a.z);
      }
      float box(vec2 pos, vec2 halfSize) {
        vec2 d = abs(pos)-halfSize;
        return length(max(d,0.))+min(max(d.x,d.y),0.);
      }
      float strip(float d,float w) {
        float aa = clamp(.52*fwidth(d),.001,.04);
        return 1.-smoothstep(w-aa,w+aa,abs(d));
      }
      float led(float d) {
        return strip(d,.024)+.32*exp(-abs(d)*24.)+.052*exp(-abs(d)*6.);
      }
      void main() {
        vec2 q = vec2(abs(p.x),p.y);
        float dist = length(p);
        float grain = hash(floor(p*310.))-.5;
        float brushed = hash(floor(p*vec2(84.,540.)))-.5;
        vec2 eye = clip.xy/clip.w*vec2(.5,-.5)+.5;
        vec2 jitter = vec2(.002*grain,.006*brushed);
        vec3 refl = texture2D(mirror,eye+jitter).rgb*.40;
        refl += texture2D(mirror,eye-jitter+vec2(0.,.012)).rgb*.30;
        refl += texture2D(mirror,eye-jitter-vec2(0.,.012)).rgb*.30;
        vec3 ray = normalize(cameraPosition-vec3(p.x,0.,p.y));
        float fresnel = .10+.33*pow(1.-ray.y,3.);
        float lane = box(p-vec2(0.,1.325),vec2(2.45,2.90));
        vec3 base = mix(vec3(.008,.016,.031),vec3(.011,.024,.044),step(lane,0.));
        vec2 tile = abs(fract((p+.5)/1.5)-.5);
        float seam = strip(min(tile.x,tile.y)*1.5,.004);
        vec3 color = (base + refl*fresnel) * (1.+.21*grain+.14*brushed-.35*seam);
        // Contact shadows stay attached to the pedestal and to the live ball.
        float foot = max(box(p+vec2(0.,3.),vec2(.584,1.084))-.025,0.);
        float shadow = max(box(p+vec2(.1,2.89),vec2(.60,1.08)),0.);
        color *= (1.-.68*exp(-shadow*3.4))*(1.-.99*exp(-foot*24.));
        color += vec3(.016,.29,.52)*exp(-foot*10.)*smoothstep(.015,.14,foot)*(1.+grain*.4);
        vec2 delta = p-ball.xz;
        color *= 1.-.85*exp(-dot(delta,delta)/(.016+.06*ball.y))/(1.+1.8*ball.y);
        vec3 ice = vec3(.29,.88,1.46);
        vec3 gold = vec3(1.65,.55,.12);
        float bounds = box(p-vec2(0.,5.425),vec2(7.5,7.));
        float circle = length(p-vec2(0.,4.225))-1.80;
        float sector = fract(atan(q.x,4.225-p.y)*3.1831);
        float gap = max(0.,abs(sector-.5)-.24)*.565;
        float free = led(length(vec2(circle,p.y<4.225 ? gap : 0.)));
        float mid = length(p-vec2(0.,12.425))-1.80;
        float arc = length(vec2(q.x,max(q.y,0.)))-${arcRadius-.025};
        float ticks = box(vec2(q.x-2.55,mod(q.y+.1,.88)-.44),vec2(.1,.021));
        float lines = max(max(led(bounds),led(lane)),max(free,led(mid)));
        lines = max(lines,led(ticks)*step(-.3,q.y)*step(q.y,3.7));
        float trim = box(p-vec2(0.,1.325),vec2(2.09,2.53));
        float tech = box(vec2(q.x-3.27,mod(q.y+.40,5.)-2.5),vec2(.36,.61));
        color += ice*(.056*strip(tech,.008)+.125*step(tech,-.04)*step(.5,fract(24.*q.x))*step(.51,abs(mod(q.y+.40,5.)-2.5)));
        color += ice*lines + gold*led(trim)*.93;
        vec3 arcColor = mix(ice,vec3(.42,1.65,.88),outside);
        if (pulse>=0.) {
          float fade = 1.-pulse;
          float wave = exp(-abs(dist-pulse*12.)*4.)*fade;
          color += (triple?gold:ice)*wave*(.13+lines);
          if (triple) arcColor = mix(arcColor,gold*2.,fade);
        }
        color += arcColor*led(arc)*step(-1.575,q.y);
        float edge = abs(box(p-vec2(1.1,5.),vec2(10.4,12.8)));
        color += ice*.31*exp(-edge*3.);
        gl_FragColor = vec4(color,1.);
        #include <colorspace_fragment>
      }`
  });
  return new THREE.Mesh(plane,material);
}

// One repeatable noise tile supplies the different scales of pitting, runoff and dust.
const grain = new Uint8Array(128*128);
let seed = 45;
for (let i=0;i<grain.length;i++) {
  seed = (Math.imul(seed,1664525)+1013904223)>>>0;
  grain[i] = seed>>>24;
}
const patina = new THREE.DataTexture(grain,128,128,THREE.RedFormat);
patina.wrapS = patina.wrapT = THREE.RepeatWrapping;
patina.magFilter = THREE.LinearFilter;
patina.generateMipmaps = true;
patina.minFilter = THREE.LinearMipmapLinearFilter;
patina.needsUpdate = true;

// All batched surfaces use metre coordinates, so the finish continues across panel seams.
function finish(color,metalness,roughness) {
  const mat = new THREE.MeshStandardMaterial({color,metalness,roughness});
  mat.onBeforeCompile = shader => {
    shader.uniforms.patina = {value:patina};
    shader.fragmentShader = 'uniform sampler2D patina;\n' + shader.fragmentShader.replace('#include <lights_physical_fragment>',`
      vec3 wp = cameraPosition - (vec4(vViewPosition,0.)*viewMatrix).xyz;
      vec3 wn = transformDirectionByInverseViewMatrix(normal,viewMatrix);
      vec3 n = abs(wn);
      vec2 p = n.y>max(n.x,n.z) ? wp.xz : n.x>n.z ? wp.zy : wp.xy;
      float grain = texture2D(patina,p*3.8).r-.5;
      float pits = texture2D(patina,p*.81).r-.5;
      float dirt = texture2D(patina,p*.13).r-.5;
      float runoff = texture2D(patina,p*vec2(.92,.047)).r-.5;
      float scratch = texture2D(patina,vec2(.19*p.x,3.6*p.y+.48*p.x)).r;
      float grime = dirt*.43+runoff*.32+pits*.56+grain*.54;
      float bevel = smoothstep(.018,.18,1.-max(n.x,max(n.y,n.z)));
      // Abrasion follows the joints between the three bumpers and the stacked pads.
      float joint = 1.;
      if (metalness<.01 && wp.z>-2.32 && wn.z>.48) {
        joint = wp.y<.72 ? .177-abs(mod(wp.x+.196,.392)-.196)
                         : min(.173-abs(wp.x),.218-abs(mod(wp.y-.7285,.475)-.2375));
      }
      float lip = 1.-smoothstep(.001,.012,abs(joint));
      float wear = smoothstep(.35,.60,grime+bevel*.10+.43*lip);
      wear = max(wear,smoothstep(.74,.92,scratch)*smoothstep(-.1,.29,dirt+pits));
      float dust = (1.-smoothstep(.03,.53,wp.y))*(.47+grime);
      diffuseColor.rgb *= 1.+grime*.72;
      diffuseColor.rgb += vec3(.066,.046,.027)*max(dust,0.);
      #ifdef USE_MAP
        if (grime<-.26 || scratch+pits*.3>.97) discard;
      #else
        float chips = wear*(.14+.25*bevel+.44*lip);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.35,.31,.24),chips);
        metalnessFactor = mix(metalnessFactor,.81,chips);
      #endif
      roughnessFactor = clamp(roughnessFactor+grime*.28+grain*.1+dust*.15-wear*.21,.14,.97);
      #include <lights_physical_fragment>
    `).replace('#include <lights_fragment_maps>',`
      // Use local irradiance for the stand. Keep the sky PMREM for glossy reflections.
      vec3 localLight = irradiance;
      #include <lights_fragment_maps>
      #if NUM_LIGHT_PROBE_GRIDS > 0
        if (probeGrid>=0) {
          irradiance = localLight;
          radiance *= .56;
        }
      #endif
    `).replace('#include <opaque_fragment>',`
      vec3 v = normalize(cameraPosition-wp);
      float grazing = pow(1.-clamp(dot(wn,v),0.,1.),3.);
      float sunset = smoothstep(.1,.93,dot(wn,normalize(vec3(.45,.27,-1.))));
      outgoingLight += mix(vec3(.06,.12,.21),vec3(1.6,.51,.115),sunset)*bevel*(.16+grazing)*metalnessFactor;
      float chrome = smoothstep(.77,.91,metalness)*(1.-smoothstep(.22,.42,roughness));
      float strip = exp(-abs(reflect(-v,wn).y-.14)*34.);
      float glint = pow(max(dot(wn,vec3(-.58,-.57,.58)),0.),38.);
      outgoingLight += chrome*(vec3(.018,.025,.04)+vec3(.62,.82,1.2)*glint+mix(vec3(.78,.96,1.3),vec3(2.1,.86,.23),sunset)*strip);
      outgoingLight *= mix(.57,1.,smoothstep(-.013,.025,joint));
      outgoingLight *= clamp(.98+grime*.40,.55,1.3);
      float nearBase = exp(-abs(wp.y-.173)*33.)*step(abs(wp.x),.68)*step(abs(wp.z+3.),1.17);
      float post = exp(-abs(abs(wp.x)-.219)*51.)*step(-2.5,wp.z)*step(wp.z,-2.18)*smoothstep(.72,.87,wp.y)*(1.-smoothstep(2.,2.12,wp.y));
      outgoingLight += vec3(.006,.135,.21)*(nearBase+post);
      outgoingLight *= mix(.14,1.,smoothstep(.01,.13,wp.y));
      #include <opaque_fragment>
    `);
  };
  return mat;
}

function temperedGlass(bayMaps,marks) {
  const material = new THREE.ShaderMaterial({
    uniforms:{...bayMaps,marks:{value:marks},patina:{value:patina}}, transparent:true, depthWrite:false,
    vertexShader:`
      varying vec3 pos;
      varying vec3 viewRay;
      varying vec3 face;
      void main() {
        pos = position;
        face = normal;
        vec4 world = modelMatrix * vec4(position,1.);
        viewRay = cameraPosition-world.xyz;
        gl_Position = projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`
      uniform sampler2D marks, patina;
      ${bay}
      varying vec3 pos;
      varying vec3 viewRay;
      varying vec3 face;
      void main() {
        vec3 v = normalize(viewRay);
        vec3 r = reflect(-v,face);
        float fresnel = pow(1.-min(1.,abs(dot(v,face))),2.1);
        float grit = texture2D(patina,pos.xy*2.7).r;
        float trace = texture2D(marks,vec2(.5+pos.x/1.744,(.5+pos.y/.994)*.3125)).a;
        float dust = texture2D(patina,pos.xy*vec2(.36,.16)).r;
        float dirt = trace*(.41+grit)*(.16+dust);
        vec2 hit = pos.xy+vec2(.027,.072);
        float ring = exp(-abs(length(hit)-.104)*285.)*(.5+.5*sin(hit.x*83.));
        float scuff = ring*grit+.12*dust*exp(-dot(hit,hit)*39.);
        vec3 sky = bayColor(r,.7+scuff*5.+dirt*3.);
        float edge = exp(-max(0.,min(.842-abs(pos.x),.467-abs(pos.y)))*34.);
        float sheen = smoothstep(.44,.46,pos.y-pos.x*.69+.23*r.y-.17*r.x);
        vec3 color = mix(vec3(.048,.109,.136),sky,.38+.58*fresnel);
        color += vec3(.14,.19,.2)*(.16*grit+.66*sheen+edge)+scuff*.34;
        float alpha = .43+fresnel*.78+edge*.28+scuff*.4;
        color *= 1.-.90*dirt;
        alpha += .32*dirt;
        vec2 target = abs(pos.xy+vec2(0.,.15))-vec2(.285,.209);
        float line = abs(max(target.x,target.y));
        float width = max(.0005,fwidth(line)*.55);
        float paint = (1.-smoothstep(.011-width,.011+width,line))*(.89+.11*grit-.53*step(.79,dust*.62+grit*.38));
        color = mix(color,vec3(.72,.80,.75),paint);
        alpha = mix(alpha,.94,paint);
        if (abs(face.z)<.5) { color = vec3(.035,.40,.29); alpha = .88; }
        gl_FragColor = vec4(color,min(alpha,.96));
        #include <colorspace_fragment>
      }`
  });
  const glass = new THREE.Mesh(new THREE.BoxGeometry(1.744,.994,.032),material);
  glass.position.set(0,3.425,-.392);
  glass.renderOrder = 3;
  return glass;
}

function shotClock(root) {
  const canvas = document.createElement('canvas');
  canvas.width = 288;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(.465,.257),
    new THREE.MeshBasicMaterial({map:texture,toneMapped:false}));
  screen.position.set(0,4.145,-.446);
  screen.name = 'Shot clock';
  root.add(screen);
  const masks = [63,6,91,79,102,109,125,7,127,111];
  const segments = [[1,0,8,2],[8,2,2,5],[8,9,2,5],[1,14,8,2],[0,9,2,5],[0,2,2,5],[1,7,8,2]];
  let remaining = 24, last;
  return (dt,ready) => {
    // A practice clock rolls over without ending a shot or awarding a penalty.
    remaining = ready ? remaining-dt : 24;
    if (remaining<=0) remaining += 24;
    const seconds = Math.ceil(remaining);
    if (last===seconds) return false;
    last = seconds;
    ctx.fillStyle = '#0d0c10';
    ctx.fillRect(0,0,288,160);
    const off = new Path2D(), on = new Path2D();
    for (const [i,num] of [...String(seconds).padStart(2,'0')].entries()) {
      for (const [j,[x,y,w,h]] of segments.entries()) {
        const path = masks[num] & (1<<j) ? on : off;
        for (let u=x;u<x+w;u++) for (let v=y;v<y+h;v++) {
          const cx = 62+i*92+8*u, cy = 16+8*v;
          path.moveTo(cx+3.55,cy);
          path.arc(cx,cy,3.55,0,Math.PI*2);
        }
      }
    }
    ctx.fillStyle = '#331b15';
    ctx.fill(off);
    ctx.shadowColor = '#ff5608';
    ctx.shadowBlur = 11;
    ctx.fillStyle = '#ffb855';
    ctx.fill(on);
    ctx.shadowBlur = 0;
    for (let i=0;i<24;i++) {
      ctx.fillStyle = i<seconds ? '#d36e2a' : '#391e17';
      ctx.fillRect(24+i*10,149,7,3);
    }
    texture.needsUpdate = true;
    return true;
  };
}

function hardware(root,bayMaps,marks) {
  const graphite = finish(0x41464a,.78,.55);
  const alloy = finish(0xa69f92,.93,.215);
  const trim = finish(0x222426,.68,.46);
  const rubber = finish(0x39393b,0,.86);
  const orange = finish(0xe34b12,.45,.32);
  const fastener = finish(0x66635e,.85,.34);
  const ink = finish(0xffffff,.10,.65);
  ink.map = marks;
  ink.alphaTest = .32;
  graphite.name = 'Goal steel';
  orange.emissive.setHex(0x7d1503);
  const led = new THREE.MeshBasicMaterial({color:0x88e6ff,toneMapped:false});
  const glass = new THREE.MeshBasicMaterial({color:0x28538c,transparent:true,opacity:.20,depthWrite:false,side:THREE.DoubleSide});
  // Additive falloff around the recessed emitters, without a full-screen phone blur pass.
  const halo = new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,forceSinglePass:true,
    vertexShader:`
      varying vec2 st;
      void main(){
        st = uv;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 st;
      void main(){
        float d = abs(st.y-.5)*2.;
        float light = .145*exp(-d*3.8)+.23*exp(-d*9.);
        gl_FragColor = vec4(.09,.70,1.,light*smoothstep(0.,.035,min(st.x,1.-st.x)));
        #include <colorspace_fragment>
      }`
  });
  const core = new THREE.MeshBasicMaterial({color:0xc0faff,toneMapped:false});
  const batches = new Map();
  function part(mat,geo,x,y,z) {
    if (!batches.has(mat)) batches.set(mat,[]);
    batches.get(mat).push(geo.translate(x,y,z));
  }
  function box(mat,x,y,z,w,h,d) {
    part(mat,new THREE.BoxGeometry(w,h,d),x,y,z);
  }
  function print(geo,left,top,w,h) {
    const uv = geo.attributes.uv;
    for (let i=0;i<uv.count;i++) {
      uv.setXY(i,(left+w*uv.getX(i))/1024,1-(top+h*(1-uv.getY(i)))/1024);
    }
    return geo;
  }
  const caution = [0,3,1024,154], pressure = [0,162,512,221], serial = [512,162,512,221];
  const tag = [0,386,512,316], stickers = [512,386,512,316];
  function decal(region,x,y,z,w,h,tilt=0,side=0,twist=0) {
    const geo = new THREE.PlaneGeometry(w,h).rotateZ(twist).rotateX(tilt).rotateY(side*Math.PI/2);
    part(ink,print(geo,...region),x,y,z);
  }
  function rod(mat,a,b,r,segments=12) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
    const axis = end.clone().sub(start);
    const center = start.lerp(end,.5);
    const geo = new THREE.CylinderGeometry(r,r,axis.length(),segments,1,mat===ink);
    if (mat===ink) print(geo,...caution);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize()));
    part(mat,geo,...center);
  }
  function slot(a,b,side=0,width=.016) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
    const x = end.clone().sub(start), length = x.length();
    const normal = side ? new THREE.Vector3(side,0,0) : new THREE.Vector3(0,0,1);
    const y = new THREE.Vector3().crossVectors(normal,x.normalize());
    const basis = new THREE.Matrix4().makeBasis(x,y,normal);
    const mid = start.lerp(end,.5);
    const bar = (mat,w,h,d,offset,rise=0) => {
      const p = mid.clone().addScaledVector(normal,offset).addScaledVector(y,rise);
      part(mat,new THREE.BoxGeometry(w,h,d).applyMatrix4(basis),...p);
    };
    bar(trim,length+.014,width*3.3,.017,-.006);
    for (const s of [-1,1]) bar(fastener,length+.01,.006,.021,-.001,s*width*1.37);
    bar(led,length,width*.96,.007,.004);
    bar(core,length-.005,width*.52,.005,.006);
    part(halo,new THREE.PlaneGeometry(length+.012,width*12).applyMatrix4(basis),...mid.addScaledVector(normal,.015));
  }
  function panel(mat,width,points,x=0,r=.012) {
    const shape = new THREE.Shape(points.map(([z,y])=>new THREE.Vector2(-z,y)));
    const bevel = Math.min(r,width*.23);
    const geo = new THREE.ExtrudeGeometry(shape,{depth:width-2*bevel,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2});
    part(mat,geo.rotateY(Math.PI/2),x-width/2+bevel,0,0);
  }
  function bolt(x,y,z,r=.018) {
    rod(trim,[x,y,z-.009],[x,y,z+.004],r*1.52,12);
    rod(alloy,[x,y,z],[x,y,z+.009],r,6);
    rod(rubber,[x,y,z+.008],[x,y,z+.01],r*.5,6);
  }

  // Ballast, isolated plinth, replaceable corner covers and padded front apron.
  box(rubber,0,.055,-3,1.22,.11,2.22);
  panel(graphite,1.19,[[-4.07,.105],[-1.936,.105],[-1.99,.42],[-2.31,.653],[-3.64,.653],[-4.025,.495]],0,.027);
  box(trim,0,.18,-1.92,1.208,.148,.052);
  box(trim,0,.331,-1.98,1.122,.186,.069);
  box(rubber,0,.133,-1.906,1.14,.029,.036);
  slot([-.546,.17,-1.895],[.546,.17,-1.895],0,.015);
  for (let i=-1;i<=1;i++) {
    panel(rubber,.354,[[-2.067,.25],[-1.888,.25],[-1.943,.46],[-2.261,.683],[-2.44,.683],[-2.09,.40]],i*.392,.026);
    for (const dx of [-.137,.137]) for (const t of [-1,1]) {
      const x = i*.392+dx, y = .604+t*.083, z = -2.102-t*.119;
      rod(trim,[x,y-.01,z-.007],[x,y+.002,z+.002],.017);
      rod(fastener,[x,y,z],[x,y+.005,z+.004],.011,6);
    }
  }
  decal(stickers,.395,.606,-2.102,.287,.199,-.959,0,-.11);
  decal(pressure,-.393,.606,-2.102,.239,.105,-.959,0,.06);
  decal(tag,-.377,.35,-1.884,.27,.167,-.256,0,.11);
  decal([373,271,105,83],.405,.312,-1.875,.086,.063,-.256);
  for (const s of [-1,1]) {
    const x = s*.61;
    panel(trim,.048,[[-4.045,.115],[-1.925,.115],[-1.982,.422],[-2.28,.654],[-3.64,.654],[-4.025,.48]],x);
    panel(graphite,.034,[[-2.64,.252],[-1.992,.252],[-2.045,.419],[-2.314,.615],[-2.555,.615]],s*.652);
    panel(graphite,.034,[[-3.52,.252],[-2.677,.252],[-2.603,.615],[-3.52,.615]],s*.652);
    panel(graphite,.034,[[-4.015,.25],[-3.57,.25],[-3.57,.615],[-3.67,.615],[-3.966,.468]],s*.652);
    slot([s*.637,.17,-3.96],[s*.637,.17,-1.98],s,.014);
    decal(serial,s*.671,.393,-2.33,.40,.175,0,s);
    decal(caution,s*.671,.305,-3.76,.325,.046,0,s);
    for (let i=0;i<8;i++) box(trim,s*.672,.41,-3.375+i*.067,.012,.15,.033);
    for (const z of [-2.115,-2.546,-3.607,-3.922]) rod(fastener,[s*.664,.31,z],[s*.679,.31,z],.017,6);
    box(fastener,s*.431,.68,-3.11,.084,.025,1.064);
    bolt(s*.557,.281,-1.87,.014);
    bolt(s*.557,.405,-1.91,.014);
  }
  box(trim,0,.688,-2.75,.78,.095,.87);
  box(trim,0,1.455,-2.39,.363,1.399,.098);
  for (const y of [1.203,1.679]) box(trim,0,y,-2.31,.353,.033,.095);
  panel(graphite,.49,[[-3.20,.712],[-2.35,.712],[-2.50,1.16],[-2.50,2.35],[-2.947,2.35],[-2.947,1.02]],0,.024);
  for (const y of [.966,1.441,1.916]) {
    panel(rubber,.356,[[-2.54,y-.193],[-2.272,y-.193],[-2.272,y+.193],[-2.54,y+.193]],0,.031);
    for (const dx of [-.146,.146]) for (const dy of [-.173,.173]) bolt(dx,y+dy,-2.24,.011);
  }
  decal(serial,.01,1.468,-2.239,.225,.099);
  decal(caution,0,1.092,-2.239,.236,.035);
  for (let i=0;i<6;i++) {
    box(trim,0,.856+i*.038,-2.238,.224,.022,.012);
    box(fastener,0,.862+i*.038,-2.229,.218,.006,.009);
  }
  // Inlaid crest on the upper crash pad.
  for (const s of [-1,1]) {
    part(alloy,new THREE.BoxGeometry(.134,.031,.008).rotateZ(s*.51),s*.056,1.905,-2.237);
    part(alloy,new THREE.BoxGeometry(.086,.014,.008).rotateZ(s*.51),s*.036,1.854,-2.237);
  }
  for (const s of [-1,1]) {
    panel(trim,.065,[[-2.98,.8],[-2.524,.8],[-2.524,2.31],[-2.899,2.31]],s*.276);
    box(graphite,s*.219,1.417,-2.402,.077,1.36,.213);
    slot([s*.219,.826,-2.29],[s*.219,2.027,-2.29]);
    slot([s*.316,.89,-2.76],[s*.316,2.024,-2.76],s,.012);
    for (const y of [1.2,1.68]) box(trim,s*.219,y,-2.276,.038,.027,.013);
    decal(pressure,s*.31,1.78,-2.636,.277,.12,0,s,Math.PI/2);
    for (const y of [.799,1.204,1.683,2.065]) bolt(s*.229,y,-2.277,.012);
    for (let i=0;i<8;i++) box(fastener,s*.316,.956+i*.044,-2.898,.012,.013,.102);
  }

  // Paired load paths, pinned through the yoke, with a piston and hose on each side.
  panel(graphite,.294,[[-2.84,2.31],[-2.62,2.18],[-1.52,2.985],[-.47,2.985],[-.47,3.087],[-1.624,3.215]],0,.02);
  decal(pressure,0,2.554,-2.07,.39,.18,.939,0,Math.PI/2);
  for (const x of [-.114,.114]) decal(caution,x,2.554,-2.07,.395,.031,.939,0,Math.PI/2);
  box(trim,0,3.042,-.503,.273,.154,.144);
  for (const s of [-1,1]) {
    panel(fastener,.057,[[-2.72,2.382],[-1.62,3.20],[-.55,3.097],[-.55,3.036],[-1.56,3.127],[-2.635,2.32]],s*.167);
    panel(graphite,.087,[[-2.584,2.248],[-1.548,2.81],[-.52,2.929],[-.52,2.985],[-1.56,2.891],[-2.552,2.346]],s*.184);
    for (let i=0;i<3;i++) rod(fastener,[s*.182,2.85+i*.043,-1.56+i*.34],[s*.182,3.04,-1.37+i*.34],.025);
    slot([s*.212,2.49,-2.398],[s*.212,3.106,-1.578],s,.01);
    slot([s*.212,3.106,-1.578],[s*.212,3.042,-.622],s,.01);
    const x = s*.31;
    const along = t => [x,1.626+t*1.27,-2.536+t*1.24];
    rod(trim,along(0),along(.595),.075,20);
    rod(alloy,along(.565),along(1),.043,32);
    for (const t of [.07,.51,.565]) rod(fastener,along(t),along(t+.031),.084,20);
    rod(ink,along(.442),along(.491),.076,24);
    rod(rubber,along(.594),along(.615),.061,24);
    rod(trim,along(.612),along(.634),.044,24);
    rod(alloy,along(.602),along(.607),.062,24);
    for (const t of [0,1]) {
      const [,y,z] = along(t);
      rod(graphite,[s*.122,y,z],[s*.377,y,z],.099,20);
      rod(alloy,[s*.372,y,z],[s*.388,y,z],.058,16);
      rod(trim,[s*.386,y,z],[s*.395,y,z],.031,6);
    }
    const path = new THREE.CatmullRomCurve3([along(.21),[s*.34,1.718,-2.173],[s*.36,1.234,-2.423],[s*.33,1.07,-2.565],[s*.265,1.04,-2.636]].map(p=>new THREE.Vector3(...p)));
    part(rubber,new THREE.TubeGeometry(path,18,.022,8,false),0,0,0);
    for (const t of [.27,.49,.73]) rod(trim,path.getPoint(t-.018).toArray(),path.getPoint(t+.018).toArray(),.029);
  }
  for (const [mat,r,w] of [[trim,.257,.642],[fastener,.234,.679],[graphite,.201,.70],[led,.14,.715],[trim,.124,.728],[alloy,.097,.745],[graphite,.059,.754]]) {
    rod(mat,[-w/2,2.30,-2.7],[w/2,2.30,-2.7],r,40);
  }
  for (const s of [-1,1]) for (let i=0;i<8;i++) {
    const a = i*Math.PI/4, y=2.30+.171*Math.cos(a), z=-2.7+.171*Math.sin(a);
    rod(alloy,[s*.35,y,z],[s*.365,y,z],.014,6);
  }

  // The through-bolted H-frame sits behind the impact plane at z = -.375.
  root.add(temperedGlass(bayMaps,marks));
  box(graphite,0,3.025,-.495,1.532,.059,.095);
  box(trim,0,3.789,-.487,1.532,.037,.048);
  box(trim,0,3.919,-.455,1.75,.025,.07);
  for (let i=0;i<8;i++) {
    const a = -.72+.18*i;
    rod(trim,[a,i%2?3.91:3.79,-.478],[a+.18,i%2?3.79:3.91,-.478],.01,6);
  }
  for (const s of [-1,1]) {
    const x=s*.728;
    box(trim,s*.875,3.425,-.442,.029,.988,.053);
    for (let i=0;i<4;i++) {
      const y = 3.09+.18*i;
      rod(trim,[s*(i%2?.873:.741),y,-.46],[s*(i%2?.741:.873),y+.18,-.46],.011,6);
    }
    box(graphite,x,3.425,-.477,.066,.888,.075);
    box(fastener,x,3.425,-.435,.025,.866,.008);
    rod(fastener,[s*.441,3.054,-.49],[x,3.775,-.502],.02);
    rod(graphite,[s*.13,3.061,-1.18],[x,3.028,-.50],.029);
    for (const y of [3.045,3.788]) {
      box(rubber,x,y,-.441,.119,.115,.027);
      bolt(x,y,-.374,.021);
    }
    box(trim,s*.885,3.425,-.4,.03,1.05,.055);
    box(graphite,0,3.425+s*.509,-.4,1.8,.032,.058);
    box(fastener,s*.898,3.425,-.375,.005,1.049,.008);
    slot([s*.855,2.947,-.379],[s*.855,3.903,-.379],0,.012);
    slot([-.86,3.425+s*.477,-.379],[.86,3.425+s*.477,-.379],0,.012);
    box(rubber,s*.783,2.916,-.396,.235,.053,.077);
    box(orange,s*.083,2.995,-.346,.018,.113,.048);
    rod(orange,[s*.072,2.941,-.338],[s*.154,3.044,-.183],.009);
    for (const y of [2.945,3.058]) bolt(s*.061,y,-.325,.012);
    box(graphite,s*.121,3.978,-.523,.046,.129,.114);
  }
  box(trim,0,3.008,-.37,.217,.187,.018);
  box(orange,0,3.002,-.35,.183,.155,.036);
  box(orange,0,3.04,-.289,.148,.02,.13);
  part(orange,new THREE.TorusGeometry(.24,.01,12,96).rotateX(Math.PI/2),0,3.05,0);
  for (let i=0;i<12;i++) {
    const a = i*Math.PI/6;
    const hook = new THREE.TorusGeometry(.009,.0027,5,12,Math.PI*1.65);
    part(orange,hook.rotateZ(-.65).rotateY(a),.239*Math.sin(a),3.032,.239*Math.cos(a));
  }
  panel(graphite,.528,[[-.584,4.018],[-.468,4.018],[-.468,4.272],[-.584,4.272]],0,.018);
  box(trim,0,4.145,-.461,.498,.277,.026);
  box(fastener,0,4.294,-.522,.514,.009,.115);
  for (let i=-3;i<=3;i++) box(trim,i*.046,4.15,-.606,.019,.109,.012);
  // Welded wire guard stands off the LED panel. Keep it out of the collision mesh.
  for (let i=-4;i<=4;i++) rod(trim,[i*.048,4.01,-.426],[i*.048,4.28,-.426],.0017,5);
  for (const s of [-1,1]) {
    box(trim,s*.24,4.145,-.435,.016,.283,.034);
    box(trim,0,4.145+s*.135,-.435,.50,.016,.034);
    for (const y of [4.021,4.269]) {
      box(fastener,s*.244,y,-.437,.041,.036,.048);
      bolt(s*.244,y,-.413,.008);
    }
    for (const dy of [.023,.07,.117]) {
      const y = 4.145+s*dy;
      rod(trim,[-.24,y,-.423],[.24,y,-.423],.0017,5);
    }
    const y = 4.10+s*.034;
    rod(fastener,[.257,y,-.526],[.288,y,-.526],.018,6);
    const lead = new THREE.CatmullRomCurve3([
      new THREE.Vector3(.282,y,-.526),new THREE.Vector3(.337+s*.015,y-.013,-.526),
      new THREE.Vector3(.363+s*.02,3.97,-.53),new THREE.Vector3(.29+s*.019,3.797,-.496)
    ]);
    part(rubber,new THREE.TubeGeometry(lead,12,.009,6),0,0,0);
  }
  const tickClock = shotClock(root);

  // Continuous low glass parapet around the same bounds as the original court.
  for (const s of [-1,1]) {
    for (const [mat,y,h,d] of [[trim,.095,.19,.14],[led,.152,.038,.17],[glass,.68,1,.029],[alloy,1.19,.025,.046]]) {
      box(mat,1.1,y,5+s*12.8,20.8,h,d);
      box(mat,1.1+s*10.4,y,5,d,h,25.6);
    }
    for (let i=-4;i<=4;i++) {
      box(alloy,1.1+i*2.31,.68,5+s*12.8,.012,1,.04);
      box(alloy,1.1+s*10.4,.68,5+i*2.84,.04,1,.012);
      box(trim,1.1+i*2.31,.28,5+s*12.8,.064,.32,.11);
      box(trim,1.1+s*10.4,.28,5+i*2.84,.11,.32,.064);
    }
  }
  for (const [mat,parts] of batches) {
    const mesh = new THREE.Mesh(mergeGeometries(parts.map(g=>g.index?g.toNonIndexed():g)),mat);
    if (mat === glass) mesh.renderOrder = 1;
    if (mat === halo) mesh.renderOrder = 4;
    root.add(mesh);
  }
  return tickClock;
}


export async function staticRooftop(renderer, arcGlow) {
  const loader = new THREE.TextureLoader();
  const [city,harbor,islands,atmosphere,globe,statue,marks] = await Promise.all([
    loader.loadAsync('./assets/rooftop.webp?v=48'),
    loader.loadAsync('./assets/rooftop-harbor.webp?v=49'),
    loader.loadAsync('./assets/rooftop-islands.webp?v=49'),
    loader.loadAsync('./assets/rooftop-sky.webp?v=49'),
    loader.loadAsync('./assets/rooftop-globe.webp?v=51'),
    loader.loadAsync('./assets/rooftop-statue.webp?v=51'),
    loader.loadAsync('./assets/rooftop-markings.svg?v=45')
  ]);
  marks.colorSpace = THREE.SRGBColorSpace;
  marks.anisotropy = Math.min(4,renderer.capabilities.getMaxAnisotropy());
  const bayMaps = {beacon:{value:new THREE.Vector2(0,-.115)}};
  for (const [name,value] of Object.entries({city,harbor,islands,atmosphere,globe,statue})) {
    value.colorSpace = THREE.SRGBColorSpace;
    value.anisotropy = Math.min(4,renderer.capabilities.getMaxAnisotropy());
    bayMaps[name] = {value};
  }
  const root = new THREE.Group();
  const sky = skyline(bayMaps);
  sky.renderOrder = -1;
  const probe = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  probe.add(sky);
  sky.material.uniforms.probe.value = true;
  let environment;
  try { environment = pmrem.fromScene(probe).texture; }
  finally { pmrem.dispose(); }
  sky.material.uniforms.probe.value = false;
  root.add(sky);
  const tickClock = hardware(root,bayMaps,marks);
  const light = new THREE.DirectionalLight(0xd2e4ff,1.85);
  light.position.set(-4,6,3);
  const rimLight = new THREE.DirectionalLight(0xfff0d7,3.6);
  rimLight.position.set(-3.2,4.6,-10);
  root.add(light,rimLight);
  const mirror = new THREE.WebGLRenderTarget(1,1);
  const floor = courtFloor(mirror.texture,arcGlow);
  root.add(floor);
  const grid = new LightProbeGridWebGL(2.4,4.8,5.4,4,8,9);
  grid.position.set(0,2.4,-1.8);
  grid.updateBoundingBox();
  grid.intensity = .74;
  return {root,sky,environment,tickClock,mirror,floor,grid};
}

// Two outward fountains break into falling stars. Each streak is one camera-facing quad.
function threePointFireworks(mobile) {
  const geometry = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry());
  geometry.instanceCount = mobile ? 248 : 400;
  const material = new THREE.ShaderMaterial({
    uniforms:{age:{value:0}}, transparent:true, depthWrite:false,
    vertexShader:`
      uniform float age;
      varying vec2 st;
      varying vec3 tint;
      varying float fade;
      void main() {
        float id = float(gl_InstanceID);
        vec4 seed = fract((id+1.)*vec4(.618034,.414214,.732051,.271828));
        float side = mod(id,2.)*2.-1.;
        bool star = mod(floor(id*.5),5.)>=2.;
        float start = star ? .255+.035*side+.085*seed.w : .22*seed.z;
        float t = max(0.,age-start);
        vec3 origin = vec3(side*.76,2.97,-.32);
        vec3 speed = vec3(side*(1.+seed.x*3.),1.8+seed.y*4.,seed.w*2.-1.);
        if (star) {
          origin += vec3(side*.56,.89,-.09);
          float a = seed.x*6.2831853;
          speed = vec3(cos(a),sin(a),seed.z-.5)*(1.44+seed.y*3.12);
        }
        float drag = exp(-2.45*t);
        vec3 head = origin+speed*((1.-drag)/2.45);
        head.y -= 1.55*t*t;
        vec3 velocity = speed*drag-vec3(0.,3.1*t,0.);
        vec4 eye = viewMatrix*vec4(head,1.);
        vec2 axis = (mat3(viewMatrix)*velocity).xy;
        float len = max(.01,length(axis));
        axis /= len;
        float width = (.044+.055*seed.y)*min(1.,-eye.z*.35);
        eye.xy += vec2(axis.y,-axis.x)*position.x*width+axis*position.y*(width+len*(.035+.065*seed.w));
        gl_Position = projectionMatrix*eye;
        st = uv;
        tint = seed.z<.22 ? vec3(.02,.84,1.) : mix(vec3(1.,.19,.004),vec3(1.,.77,.085),seed.w);
        float life = star ? .55+.54*seed.y : .41+.37*seed.x;
        fade = step(start,age)*(1.-smoothstep(.28*life,life,t))*(.83+.17*sin(41.*t+id));
      }`,
    fragmentShader:`
      varying vec2 st;
      varying vec3 tint;
      varying float fade;
      void main() {
        float x = abs(st.x-.5)*2.;
        float tip = smoothstep(0.,.78,st.y)*(1.-smoothstep(.77,1.,st.y));
        float core = exp(-x*x*24.);
        vec3 rgb = mix(tint,vec3(1.),.36*tip*core);
        gl_FragColor = vec4(rgb,fade*tip*(1.35*core+.47*exp(-3.8*x)));
        #include <colorspace_fragment>
      }`
  });
  const mesh = new THREE.Mesh(geometry,material);
  mesh.name = 'Three-point fireworks';
  mesh.frustumCulled = mesh.visible = false;
  mesh.renderOrder = 5;
  return mesh;
}

// Filtered air rising into the flash, then a brief low impact as the ring opens.
function courtSweep(audio, toRoof) {
  const source = audio.createBufferSource();
  source.buffer = audio.createBuffer(1,28800,24000);
  const samples = source.buffer.getChannelData(0);
  let air = 0;
  for (let i=0;i<samples.length;i++) {
    const t = i/24000, hit = Math.max(0,t-.22);
    const gust = Math.exp(-Math.abs(t-.27)*(t<.27 ? 13 : 5.8));
    air += (Math.random()*2-1-air)*(.035+.26*gust);
    const phase = toRoof ? 230*t + 460*t*t : 720*t - 400*t*t;
    const sweep = Math.sin(2*Math.PI*phase) * Math.min(1,t*35) * Math.exp(-Math.abs(t-.3)*7);
    const impact = Math.exp(-9*hit)*Math.sin(560*hit+24*(1-Math.exp(-33*hit)));
    samples[i] = .5*air*gust + .21*sweep + .36*impact;
  }
  source.connect(audio.destination);
  source.start();
}

// The outgoing court is already tone mapped. Reveal the live incoming camera underneath it.
function captureCourt(renderer, camera, rim, toRoof) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const still = new THREE.FramebufferTexture(size.x,size.y);
  still.minFilter = still.magFilter = THREE.LinearFilter;
  renderer.copyFramebufferToTexture(still);
  const center = rim.clone().project(camera);
  if (center.z>1 || Math.abs(center.x)>.88 || Math.abs(center.y)>.88) center.set(0,0,0);
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    depthTest:false,depthWrite:false,transparent:true,toneMapped:false,
    uniforms:{
      still:{value:still}, progress:{value:0}, aspect:{value:size.divideScalar(Math.min(size.x,size.y))},
      origin:{value:new THREE.Vector2(center.x*.5+.5,center.y*.5+.5)},
      light:{value:toRoof ? new THREE.Vector3(.15,.84,1) : new THREE.Vector3(1,.61,.16)}
    },
    vertexShader:`
      varying vec2 st;
      void main() {
        st = uv;
        gl_Position = vec4(position.xy,0.,1.);
      }`,
    fragmentShader:`
      uniform sampler2D still;
      uniform vec2 aspect, origin;
      uniform vec3 light;
      uniform float progress;
      varying vec2 st;
      void main() {
        vec2 p = (st-origin)*aspect;
        float r = length(p);
        float t = progress;
        float power = smoothstep(0.,.16,t)*(1.-smoothstep(.71,1.,t));
        float flash = exp(-190.*(t-.17)*(t-.17));
        float reach = length(max(origin,1.-origin)*aspect);
        float radius = (reach+.16)*pow(smoothstep(.12,.98,t),1.32);
        float d = r-radius;
        float wave = exp(-abs(d)*13.);
        // A narrow spectral edge and scattered radial streaks travel with the front.
        float ray = floor(atan(p.y,p.x)*97.);
        float seed = fract(sin(ray*32.17)*431.9);
        float sparks = smoothstep(.81,.99,seed)*exp(-abs(d-.12*seed)*21.)*smoothstep(.10,.36,r);
        float ring = exp(-abs(d)*310.)+.45*exp(-abs(d-.022)*370.);
        float flare = flash*exp(-r*5.)*(1.+2.6*exp(-abs(p.y)*165.));
        float glow = power*(.57*wave+ring+.74*sparks+flare);
        vec2 offset = st-origin;
        vec2 uv = origin+offset*(1.-power*(.052+.085*wave));
        vec2 fringe = .014*power*wave*offset;
        vec3 old = vec3(texture2D(still,uv+fringe).r,texture2D(still,uv).g,texture2D(still,uv-fringe).b);
        old *= 1.-power*(.18+.16*r);
        float cover = smoothstep(-.025,.018,d);
        vec3 color = mix(old,light,clamp(glow,0.,1.)) + (ring+flare)*power*.86;
        float alpha = mix(1.,max(cover,min(glow,1.)),smoothstep(.02,.16,t));
        float bars = 1.-smoothstep(.047*power,.047*power+.002,min(st.y,1.-st.y));
        gl_FragColor = vec4(color*(1.-bars),max(alpha,bars));
      }`
  }));
  const dolly = camera.clone();
  return {
    progress:0,
    draw(renderCourt) {
      const aspect = quad.material.uniforms.aspect.value;
      renderer.getDrawingBufferSize(aspect);
      aspect.divideScalar(Math.min(aspect.x,aspect.y));
      const progress = this.progress;
      const approach = 1-THREE.MathUtils.smoothstep(progress,.16,1);
      dolly.copy(camera);
      dolly.translateZ(-1.12*approach);
      dolly.rotateX(.075*approach);
      dolly.rotateZ((toRoof ? -.044 : .044)*approach);
      renderCourt(dolly);
      quad.material.uniforms.progress.value = progress;
      const clear = renderer.autoClear;
      renderer.autoClear = false;
      try { quad.render(renderer); }
      finally { renderer.autoClear = clear; }
    },
    dispose() {
      still.dispose();
      quad.material.dispose();
    }
  };
}

export async function createRooftop(renderer, arcGlow, mobile) {
  const [{root,sky,environment,tickClock,mirror,floor,grid},data] = await Promise.all([
    staticRooftop(renderer,arcGlow),
    new THREE.FileLoader().setResponseType('arraybuffer').loadAsync('./assets/rooftop-sh.bin?v=53')
  ]);
  // Three packs its nine RGB coefficients into seven padded RGBA16F volumes.
  const {x,y,z} = grid.resolution;
  const depth = 7*(z+2);
  if (data.byteLength!==x*y*depth*8) throw new Error('Invalid rooftop light probes');
  grid.texture = new THREE.Data3DTexture(new Uint16Array(data),x,y,depth);
  grid.texture.type = THREE.HalfFloatType;
  grid.texture.minFilter = grid.texture.magFilter = THREE.LinearFilter;
  grid.texture.needsUpdate = true;
  root.add(grid);

  const traffic = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1,16,8),new THREE.MeshStandardMaterial({color:0x415383,metalness:.63,roughness:.35}));
  hull.scale.set(1.28,.22,.45);
  hull.rotation.y = -.61;
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(.058,8,6),new THREE.MeshBasicMaterial({color:0xffbd90,toneMapped:false}));
  beacon.position.set(-1.05,.01,-.77);
  const windowStrip = new THREE.Mesh(new THREE.BoxGeometry(1.6,.063,.30),new THREE.MeshBasicMaterial({color:0xbfeeff,toneMapped:false}));
  windowStrip.rotation.y = hull.rotation.y;
  windowStrip.position.set(-.23,-.05,.32);
  traffic.add(hull,beacon,windowStrip);
  const escort = traffic.clone();
  escort.scale.setScalar(.67);
  root.add(traffic,escort);

  const lastView = new THREE.Matrix4();
  const sign = document.createElement('canvas');
  sign.width = 1024;
  sign.height = 128;
  const map = new THREE.CanvasTexture(sign);
  map.colorSpace = THREE.SRGBColorSpace;
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(4,.5),
    new THREE.MeshBasicMaterial({map,transparent:true,toneMapped:false}));
  plaque.position.set(4.8,.67,-7.72);
  plaque.renderOrder = 2;
  root.add(plaque);
  function setName(name) {
    const ctx = sign.getContext('2d');
    ctx.clearRect(0,0,1024,128);
    ctx.fillStyle = '#cfedff';
    ctx.shadowColor = '#009aff';
    ctx.shadowBlur = 14;
    ctx.textAlign = 'center';
    ctx.font = '80px Modeng, sans-serif';
    ctx.letterSpacing = '14px';
    ctx.fillText(name || 'COURTSIDE 2077',512,94,978);
    map.needsUpdate = true;
    lastView.identity();
  }

  const reflected = new THREE.PerspectiveCamera();
  const fireworks = threePointFireworks(mobile);
  root.add(fireworks);
  const uniforms = floor.material.uniforms;
  const direction = new THREE.Vector3();
  let scoredAt = -10;
  function hit(value,time) {
    scoredAt = time;
    uniforms.triple.value = value === 3;
  }
  function renderMirror(renderer,scene,camera,time,ball) {
    const phase = .075*time-1.2;
    sky.material.uniforms.beacon.value.set(.55*Math.cos(phase),.115*Math.sin(phase));
    const angle = .211 + .024*time;
    traffic.position.set(62*Math.sin(angle),29+2*Math.sin(angle*3),-62*Math.cos(angle)).add(camera.position);
    escort.position.copy(traffic.position).addScaledVector(direction.set(-1,-.52,-.72),2.15);
    if (ball) uniforms.ball.value.copy(ball);
    else uniforms.ball.value.y = 50;
    const t = time-scoredAt;
    uniforms.pulse.value = t < 1 ? t : -1;
    fireworks.visible = uniforms.triple.value && t>=0 && t<1.4;
    fireworks.material.uniforms.age.value = t;
    // The deck reflection can be reused between shots when only distant traffic moves.
    camera.updateMatrixWorld();
    if (!ball && !fireworks.visible && lastView.equals(camera.matrixWorld) && reflected.projectionMatrix.equals(camera.projectionMatrix)) return;
    if (ball || fireworks.visible) lastView.identity();
    else lastView.copy(camera.matrixWorld);
    // A low resolution mirrored pass supplies real parallax through the satin finish.
    const size = mobile ? 336 : 528;
    mirror.setSize(Math.round(size*Math.min(1,camera.aspect)),Math.round(size*Math.min(1,1/camera.aspect)));
    reflected.projectionMatrix.copy(camera.projectionMatrix);
    reflected.position.copy(camera.position);
    reflected.position.y *= -1;
    camera.getWorldDirection(direction);
    direction.y *= -1;
    reflected.lookAt(direction.add(reflected.position));
    floor.visible = false;
    try {
      renderer.setRenderTarget(mirror);
      renderer.render(scene,reflected);
    } finally {
      renderer.setRenderTarget(null);
      floor.visible = true;
    }
  }
  function applyCourt(toRoof, campus, ball, net) {
    if (toRoof) tickClock(0,false);
    ball.setSupports(toRoof ? root : campus);
    ball.setRooftop(toRoof);
    net.setWhite(toRoof);
    root.visible = toRoof;
    campus.visible = !toRoof;
  }
  return {root,setName,hit,renderMirror,environment,tickClock,captureCourt,courtSweep,applyCourt};
}
