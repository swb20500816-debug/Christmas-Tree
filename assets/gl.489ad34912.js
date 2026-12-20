var e=`#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;function t(e,t,n){let r=e.createProgram();for(let[i,a]of[[e.VERTEX_SHADER,t],[e.FRAGMENT_SHADER,n]]){let t=e.createShader(i);t&&(e.shaderSource(t,a),e.compileShader(t),e.attachShader(r,t))}return e.linkProgram(r),r}async function n(e,t,n){let r=e.getExtension(`KHR_parallel_shader_compile`),i=()=>t.some(t=>!e.getProgramParameter(t,r.COMPLETION_STATUS_KHR));for(;r&&!e.isContextLost()&&i();)await new Promise(e=>setTimeout(e,16));let a=t.find(t=>!e.getProgramParameter(t,e.LINK_STATUS));if(!a)return!0;let o=(e.getAttachedShaders(a)??[]).map(t=>e.getShaderInfoLog(t));return console.error(`${n}着色器编译失败`,e.getProgramInfoLog(a),...o),!1}async function r(e,r,i,a){let o=t(e,r,i);return await n(e,[o],a)?o:null}function i(e,t,n){return Object.fromEntries(n.map(n=>[n,e.getUniformLocation(t,n)]))}export{i as a,n as i,r as n,t as r,e as t};