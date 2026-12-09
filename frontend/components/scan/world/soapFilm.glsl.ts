// The soap film (plan 3.11): thin-film interference in one small shader, because the stock transmission material looked like a glass marble.
// Real film does five things and so does this: eight wavelengths for a water film (index 1.33) with the half-wave shift mixed to RGB;
// thickness that drains to the bottom, swirls and thins to almost black at the top; Fresnel for water (clear head-on, a mirror at the rim);
// both walls (the far one dimmer); a slight wobble. The film has no hue of its own, so it never carries meaning.

const NOISE_GLSL = `
vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;} vec4 mod289(vec4 x){return x-floor(x*(1./289.))*289.;}
vec4 perm(vec4 x){return mod289(((x*34.)+1.)*x);} vec4 tis(vec4 r){return 1.79284291400159-.85373472095314*r;}
float snoise(vec3 v){ const vec2 C=vec2(1./6.,1./3.); const vec4 D=vec4(0.,.5,1.,2.);
 vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx); vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.-g;
 vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy); vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
 i=mod289(i); vec4 p=perm(perm(perm(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
 float n_=.142857142857; vec3 ns=n_*D.wyz-D.xzx; vec4 j=p-49.*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.*x_);
 vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.-abs(x)-abs(y); vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
 vec4 s0=floor(b0)*2.+1.; vec4 s1=floor(b1)*2.+1.; vec4 sh=-step(h,vec4(0.)); vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
 vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
 vec4 norm=tis(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3))); p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
 vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.); m=m*m;
 return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3))); }`;

/** WAVES 8 is the full film; the lite tier defines WAVES 4 (four wavelengths, one wall). */
export const FILM_VERTEX = `${NOISE_GLSL}
  uniform float t, seed, rad; varying vec3 wN, wP, oP;
  void main(){ vec3 p = position; float w = snoise(normalize(p)*1.3 + vec3(seed, t*.25, 0.)) * .018 * rad;
    p += normal * w; oP = position / rad;
    vec4 wp = modelMatrix * vec4(p,1.); wP = wp.xyz; wN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp; }`;

export const FILM_FRAGMENT = `${NOISE_GLSL}
  uniform float t, seed, uDay, uAlpha; uniform samplerCube env; varying vec3 wN, wP, oP;
  float film(float d, float cosT, float lam){ return .5 - .5*cos(12.566371 * 1.33 * d * cosT / lam + 3.14159); }
  void main(){
    vec3 V = normalize(cameraPosition - wP); vec3 N = normalize(wN); if(!gl_FrontFacing) N = -N;
    float cosI = clamp(dot(N, V), 0., 1.);
    vec3 q = oP * 1.6 + vec3(seed, -t*.10, t*.04);
    float sw = snoise(q + .6*vec3(snoise(q*1.7+t*.05), snoise(q*1.7+3.1), 0.));
    float h = clamp(.5 - .5*oP.y + .22*sw, 0., 1.);
    float d = mix(40., 720., pow(h, 1.15));
    float sinT2 = (1. - cosI*cosI) / (1.33*1.33); float cosT = sqrt(1. - sinT2);
    vec3 col = vec3(0.);
    #if WAVES == 8
    col += film(d,cosT,680.)*vec3(.55,0.,0.); col += film(d,cosT,630.)*vec3(.65,.05,0.);
    col += film(d,cosT,590.)*vec3(.45,.35,0.); col += film(d,cosT,555.)*vec3(.10,.55,.02);
    col += film(d,cosT,520.)*vec3(0.,.55,.15); col += film(d,cosT,490.)*vec3(0.,.30,.45);
    col += film(d,cosT,460.)*vec3(.06,.05,.65); col += film(d,cosT,425.)*vec3(.18,0.,.55);
    #else
    col += film(d,cosT,650.)*vec3(1.,.04,0.); col += film(d,cosT,550.)*vec3(.2,1.,.2);
    col += film(d,cosT,490.)*vec3(0.,.55,.9); col += film(d,cosT,430.)*vec3(.3,0.,1.);
    col *= .55;
    #endif
    float m = (col.r+col.g+col.b)/3.; col = max(mix(vec3(m), col, 2.1), 0.) * 1.25;
    float F = .006 + .994 * pow(1. - cosI, 5.);
    vec3 R = reflect(-V, N); vec3 e = textureCube(env, R).rgb; e = pow(e, vec3(1.7)) * 2.2;
    vec3 c = e * col * F * 2.6 + col * F * .35;
    c += vec3(.75,.92,1.) * pow(1. - cosI, 10.) * .22;
    c *= 1. - .25*smoothstep(.75, 1., h) * (1. - F);
    c *= gl_FrontFacing ? 1. : .45;
    // on the light theme the film is drawn with normal blending: the brightness becomes its coverage and the colour is darkened
    float lum = max(c.r, max(c.g, c.b));
    vec3 dayCol = c / max(lum, .001) * .55;
    gl_FragColor = uDay > .5 ? vec4(dayCol, clamp(lum * 1.6, 0., .85) * uAlpha) : vec4(c * uAlpha, 1.); }`;
