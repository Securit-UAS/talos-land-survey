'use strict';

const surveyTypes = {
  desktop: 'Desktop land assessment',
  aerial: 'Physically acquired aerial survey',
  training: 'Training/demo survey'
};
const surveyFields = {
  imagerySource: 'Imagery source',
  captureDate: 'Capture date',
  resolution: 'Imagery resolution',
  positionalAccuracy: 'Known positional accuracy',
  boundarySource: 'Boundary provenance',
  reviewer: 'Reviewer',
  reviewDate: 'Review date',
  reviewStatus: 'Review status',
  limitations: 'Survey limitations and notes'
};
const surfaceOptions = ['Not specified', 'Asphalt / tarmac', 'Concrete', 'Block paving', 'Gravel / aggregate', 'Natural grass', 'Artificial grass', 'Rubberised surface', 'Bare earth', 'Water', 'Mixed surface', 'Unknown'];

function normalizeSurveyDetails(value = {}, training = false) {
  value ||= {};
  const details = Object.fromEntries(Object.keys(surveyFields).map(key => [
    key, typeof value[key] === 'string' ? value[key] : ''
  ]));
  details.type = training || value.type === 'training' ? 'training' :
    value.type === 'aerial' ? 'aerial' : 'desktop';
  if (!['Draft', 'In review', 'Reviewed'].includes(details.reviewStatus)) details.reviewStatus = 'Draft';
  return details;
}

function groupMeasurements(features, measure) {
  return features.reduce((totals, feature) => {
    if (feature.type === 'point') totals.points++;
    else totals[feature.type] += measure(feature);
    return totals;
  }, {area: 0, line: 0, points: 0});
}

function classifyMeasurements(features, measure, geometry) {
  const groups = new Map();
  for (const feature of features) {
    if (!groups.has(feature.kind)) groups.set(feature.kind, []);
    groups.get(feature.kind).push(feature);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([kind, members]) => {
    const totals = groupMeasurements(members, measure);
    const areas = members.filter(feature => feature.type === 'area');
    let unique = null;
    if (geometry && areas.length && geometry.eligible(kind)) {
      const union = geometry.clipper.union(...areas.map(geometry.polygon));
      unique = geometry.area(geometry.clipper.intersection(union, geometry.extent));
    }
    return {kind, ...totals, unique};
  });
}

function scheduleCsv(rows) {
  const escape = value => {
    const text = String(value ?? '');
    const safe = typeof value === 'string' && /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return rows.map(row => row.map(escape).join(',')).join('\r\n');
}

function isSimpleRing(points) {
  const ring = [...points];
  if (ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1]) ring.pop();
  if (ring.length < 3 || new Set(ring.map(p => p.join(','))).size !== ring.length) return false;
  const cross = (a,b,c) => (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
  const opposite = (a,b) => a === 0 || b === 0 || Math.sign(a) !== Math.sign(b);
  const edges = ring.map((start, index) => {
    const end = ring[(index+1)%ring.length];
    return {start,end,index,left:Math.min(start[0],end[0]),right:Math.max(start[0],end[0]),
      bottom:Math.min(start[1],end[1]),top:Math.max(start[1],end[1])};
  }).sort((a,b) => a.left-b.left);
  for (let i=0; i<edges.length; i++) {
    const a=edges[i];
    for (let j=i+1; j<edges.length && edges[j].left<=a.right; j++) {
      const b=edges[j];
      if (a.top<b.bottom || b.top<a.bottom) continue;
      const distance=Math.abs(a.index-b.index);
      if (distance===1 || distance===ring.length-1) {
        const first=(a.index+1)%ring.length===b.index ? a : b;
        const next=first===a ? b : a;
        const point=first.end, before=first.start, after=next.end;
        if (cross(before,point,after)===0 &&
            (before[0]-point[0])*(after[0]-point[0])+(before[1]-point[1])*(after[1]-point[1])>0) return false;
        continue;
      }
      if (opposite(cross(a.start,a.end,b.start),cross(a.start,a.end,b.end)) &&
          opposite(cross(b.start,b.end,a.start),cross(b.start,b.end,a.end))) return false;
    }
  }
  return true;
}
