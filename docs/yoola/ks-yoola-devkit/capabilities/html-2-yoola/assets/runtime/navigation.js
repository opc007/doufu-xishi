// Sequential keyboard focus follows the scene tree. Focusable items in a modal
// stay inside its scope. At a non-modal boundary return control to the host.
const controls = new Set(['button','input','select','textarea','summary']);
function tabOrder(node) {
  const raw=node.getAttribute('tabindex');
  if(raw!==null && /^[+-]?\d+$/.test(raw.trim()))return Number(raw);
  if(controls.has(node.name) || (['a','area'].includes(node.name) && node.hasAttribute('href')) ||
     node.getAttribute('contenteditable')==='true')return 0;
  return -1;
}
export function moveFocus(tree,reverse) {
  tree.ensureLayout();
  const modal=tree.modals.at(-1),root=modal??tree.body;
  if(!root)return false;
  const available=[];
  function visit(node) {
    if(node.nodeType!==1||node.hidden||node.layoutHidden||node.hasAttribute('inert')||node.computed?.display==='none'||
       (node.name==='dialog'&&!node.open)||(node.name==='fieldset'&&node.disabled))return;
    const order=tabOrder(node);
    if(order>=0&&!node.disabled&&node.computed?.visibility!=='hidden'&&
       !(node.name==='input'&&node.type==='hidden'))available.push({node,order});
    for(const child of node._children)visit(child);
  }
  visit(root);
  available.sort((a,b)=>(a.order||Infinity)-(b.order||Infinity));
  if(!available.length)return !!modal;
  const current=tree.activeElement,index=available.findIndex(item=>item.node===current);
  const nextIndex=index<0?(reverse?available.length-1:0):index+(reverse?-1:1);
  const next=available[nextIndex]??(modal?available[reverse?available.length-1:0]:null);
  if(!next){current.blur();return false;}
  if(current!==next.node){
    current?.blur();
    if(next.node.isConnected){
      next.node.focus();
      if(next.node.isConnected&&tree.activeElement===next.node)next.node.scrollIntoView({block:'nearest'});
    }
  }
  return true;
}
