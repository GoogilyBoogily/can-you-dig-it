import { expect, test } from 'bun:test';
import { K, DEFAULTS } from '../src/model';
import { clearanceOf, lipJoint, lipSeatHeight } from '../src/features/joints';
import { stand } from '../src/features/pose';
import { geo } from './geo';

for (const slope of [0,3,7,10]) for (const fit of [-0.2,0,0.3]) {
  test(`concealed lip mating pair seats above its blind floor: slope ${slope}, fit ${fit}`, () => geo.arena(() => {
    const clearance = clearanceOf({...DEFAULTS,fit});
    const seatHeight = lipSeatHeight(Math.tan(slope * Math.PI / 180));
    const joint = lipJoint(geo,{seatHeight,insideWidth:126,clearance,concealed:true});
    const seatedTab = stand(joint.tab,{rotate:[0,90,0],translate:[-K.lipTabT / 2,0,seatHeight]});
    const cavity = geo.union([joint.pocket,joint.flare]);
    expect(seatedTab.boundingBox().min[2]).toBeCloseTo(K.lipFloor + clearance,7);
    expect(geo.isect(seatedTab,cavity).volume()).toBeCloseTo(seatedTab.volume(),7);
    expect(Math.abs(geo.diff(seatedTab,[cavity]).volume())).toBeLessThan(1e-7);
    expect(joint.pocket.boundingBox().min[2]).toBeCloseTo(K.lipFloor,7);
    expect(joint.flare.boundingBox().min[2]).toBeCloseTo(K.lipFloor,7);
  }));
}
