import * as T from 'three'

// A single draw may span hundreds of metres. Retain original triangle order
// and compact only the ranges intersecting the current camera. Never compact
// collision meshes, and restore the full batch when rendering shadow casters.
function uploadPrefix(attribute:T.BufferAttribute,count:number){
  attribute.clearUpdateRanges()
  if(!count)return
  attribute.addUpdateRange(0,count*attribute.itemSize)
  attribute.needsUpdate=true
}

type Batch=(vp:T.Matrix4,shadows:boolean)=>void
export function visibilityBatches(root:T.Object3D,far=false){
  const batches:Batch[]=[]
  const local=new T.Matrix4(),frustum=new T.Frustum()
  const point=new T.Vector3(),matrix=new T.Matrix4()
  root.traverse(mesh=>{
    if(!(mesh instanceof T.Mesh)||mesh.geometry.userData.shared&&!(mesh instanceof T.InstancedMesh))return
    const g:T.BufferGeometry=mesh.geometry
    const inst=mesh instanceof T.InstancedMesh?mesh:null
    const count=inst?inst.count:g.index?.count??g.attributes.position.count
    if(count<(inst?96:1800)||g.groups.length&&!inst||Array.isArray(mesh.material))return
    if(inst&&!inst.instanceColor)return
    const step=inst?12:far?96:288
    const boxes:T.Box3[]=[]
    const indices=inst?null:g.index?.array??Uint32Array.from({length:count},(_,i)=>i)
    const matrices=inst?.instanceMatrix.array.slice(),colors=inst?.instanceColor?.array.slice()
    if(inst) {
      if(!g.boundingBox)g.computeBoundingBox()
      inst.computeBoundingSphere()
      inst.instanceMatrix.setUsage(T.DynamicDrawUsage)
      inst.instanceColor!.setUsage(T.DynamicDrawUsage)
    }else if(indices){
      g.setIndex(new T.BufferAttribute(indices.slice(),1).setUsage(T.DynamicDrawUsage))
    }
    const piece=new T.Box3()
    for(let i=0;i<count;i+=step){
      const box=new T.Box3()
      for(let j=i;j<Math.min(i+step,count);j++){
        if(inst){
          inst.getMatrixAt(j,matrix)
          box.union(piece.copy(g.boundingBox!).applyMatrix4(matrix))
        }else box.expandByPoint(point.fromBufferAttribute(g.attributes.position,indices![j]))
      }
      boxes.push(box.expandByScalar(.05))
    }
    const visible=new Uint8Array(boxes.length).fill(1)
    batches.push((vp,shadows)=>{
      const all=shadows&&mesh.castShadow
      frustum.setFromProjectionMatrix(local.multiplyMatrices(vp,mesh.matrixWorld))
      let dirty=false
      for(let k=0;k<boxes.length;k++){
        const next=all||frustum.intersectsBox(boxes[k])?1:0
        if(next!==visible[k]){visible[k]=next;dirty=true}
      }
      if(!dirty)return
      let n=0
      for(let k=0;k<boxes.length;k++){
        if(!visible[k])continue
        const from=k*step,to=Math.min(from+step,count)
        if(inst&&matrices&&colors){
          inst.instanceMatrix.array.set(matrices.subarray(from*16,to*16),n*16)
          inst.instanceColor!.array.set(colors.subarray(from*3,to*3),n*3)
        }else if(indices)g.index!.array.set(indices.subarray(from,to),n)
        n+=to-from
      }
      if(inst){
        inst.count=n
        uploadPrefix(inst.instanceMatrix,n)
        uploadPrefix(inst.instanceColor!,n)
      }else{
        g.setDrawRange(0,n)
        uploadPrefix(g.index!,n)
      }
    })
  })
  return (vp:T.Matrix4,shadows:boolean)=>{for(const update of batches)update(vp,shadows)}
}
