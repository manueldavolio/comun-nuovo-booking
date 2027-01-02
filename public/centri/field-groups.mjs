// The whole overlaps any part. Two different parts remain independent.
export function fieldsConflict(center,left,right){
  return left===right || !!center.fieldGroups?.some(({whole,parts})=>
    whole===left&&parts.includes(right) || whole===right&&parts.includes(left));
}
export function slotOverlap(center,a,b){
  return a.date===b.date&&a.start<b.end&&a.end>b.start&&fieldsConflict(center,a.resourceId,b.resourceId);
}
