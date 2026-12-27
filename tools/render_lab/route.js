function labRoute(route, fraction, pitch) {
 const t=1-Math.abs(2*fraction-1);
 const camera={center:[42.45,43.35],zoom:11,bearing:0,pitch};
 switch(route){
  case 'northwest':{
   const offset=35*fraction/Math.SQRT2;
   camera.center=[42.439-offset/80.94864,43.355+offset/111.31949];
   camera.bearing=-45;
   camera.pitch=83-2*Math.cos(fraction*2*Math.PI);
   camera.zoom=14.1+.2*Math.sin(fraction*Math.PI);
   break
  }
  case 'flight':{
   // Local east/north kilometres, clockwise around Elbrus. Keep heading unwrapped.
   const a=fraction*2*Math.PI;
   camera.center=[42.45+7.5*Math.sin(a)/80.94864,43.35+7.5*Math.cos(a)/111.31949];
   camera.bearing=125+360*fraction+12*Math.sin(2*a);
   camera.pitch=Math.min(80,Math.max(0,pitch+6*Math.sin(2*a)));
   camera.zoom=14.25+.32*Math.sin(a);
   break
  }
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
