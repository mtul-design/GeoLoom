function labRoute(route, fraction, pitch) {
 const t=1-Math.abs(2*fraction-1);
 const camera={center:[42.45,43.35],zoom:11,bearing:0,pitch};
 switch(route){
  case 'pan': camera.center[0]+=.05*t;break;
  case 'fast': camera.center[0]+=.36*t;break;
  case 'ridge': camera.zoom=13;camera.center[0]+=.09*t;break;
  case 'orbit': camera.zoom=15;camera.bearing=90*t;break;
  case 'zoom': camera.zoom=9+4*t;break;
  case 'tilt': camera.bearing=60*t;camera.pitch=pitch*(1-t);camera.zoom=11.82-1.12*t;break;
  default: throw Error('Unknown route');
 }
 return camera
}
if(typeof module!=='undefined')module.exports=labRoute;
