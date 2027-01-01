import { useEffect, useId, useState } from "react";
import { fetchContingencyPois, type ManualStop, type PoiSnapshot } from "../api";
import type { ChecklistScope } from "../trip-checklist";
import { alternatives, chooseContingency, CONTINGENCY_LIMIT, contingencyContext, contingencyKey, previewContingency, readContingencies, sameContingencies, saveContingencies, validContingencyRoute, type Contingency } from "../manual-contingency";
import { effortDates } from "../manual-effort";

type Props = { scope: ChecklistScope | null; source:string; stops:ManualStop[]; blocked:boolean;
  onApply:(plan:Contingency,catalog:PoiSnapshot[],context:string,expected:Contingency[])=>string };
type Preview=NonNullable<ReturnType<typeof previewContingency>>;
type Metric=Preview["before"]["walking"];
function estimate(value:number|undefined,unit:string) {
  return value===undefined ? "未知" : value+" "+unit;
}
function total(metric:Metric,unit:string) {
  return (metric.known ? metric.total+" "+unit : "暂无可计入估算") + (metric.unknown ? "；未知 "+metric.unknown+" 项" : "");
}

export default function ManualContingency(props:Props) {
  const scope=props.scope;
  const id=useId();
  const enabled=props.source==="local" && !!scope && !!effortDates(scope.start,scope.end).length;
  const [expanded,setExpanded]=useState(false);
  const [catalog,setCatalog]=useState<PoiSnapshot[]|null>(null);
  const [catalogError,setCatalogError]=useState(false);
  const [retries,setRetries]=useState(0);
  const [plans,setPlans]=useState<Contingency[]|null>(()=>enabled && scope ? readContingencies(scope):null);
  const [original,setOriginal]=useState("");
  const [alternate,setAlternate]=useState("");
  const [preview,setPreview]=useState<{context:string;plan:Contingency;expected:Contingency[];catalog:PoiSnapshot[];result:Preview}|null>(null);
  const [warning,setWarning]=useState("");
  const [notice,setNotice]=useState("");
  const context=contingencyContext(scope,props.stops,props.source);
  const valid=!!scope && validContingencyRoute(scope,props.stops);
  const available=!!scope && enabled && valid && catalog!==null && plans!==null && !props.blocked;
  const current=preview && preview.context===context && available && preview.catalog===catalog && sameContingencies(preview.expected,plans) ? preview:null;
  const choices=available?alternatives(scope!,props.stops,catalog!,original):[];
  useEffect(()=>{
    if (!enabled || !expanded || !scope) return;
    let active=true;
    setCatalog(null);setCatalogError(false);
    fetchContingencyPois(scope.cities.join(",")).then(items=>{
      if (!active) return;
      if (!Array.isArray(items)) {setCatalogError(true);return;}
      setCatalog(items);
    }).catch(()=>{if(active)setCatalogError(true);});
    return ()=>{active=false;};
  },[enabled,expanded,retries,scope?.key]);
  useEffect(()=>{
    if (!enabled || !scope) return;
    const refresh=()=>{
      const latest=readContingencies(scope);
      setPlans(old=>old && sameContingencies(old,latest)?old:latest);
    };
    const change=(event:StorageEvent)=>{if(event.key===null||event.key===contingencyKey(scope))refresh();};
    window.addEventListener("storage",change);window.addEventListener("focus",refresh);
    return ()=>{window.removeEventListener("storage",change);window.removeEventListener("focus",refresh);};
  },[enabled,scope?.key]);
  useEffect(()=>{
    if(preview&&!current){setPreview(null);setWarning("路线、备选清单或地点目录已变化，请重新预览。");}
  },[preview,current]);
  function clear() {setPreview(null);setWarning("");setNotice("");}
  function persist(next:Contingency[]){
    if (!scope || !plans || props.blocked) return false;
    const state=saveContingencies(scope,plans,next);
    if(state==="saved"){setPlans(next);return true;}
    if(state==="changed"){
      setPlans(readContingencies(scope));setWarning("其他页面已修改或无法读取备选清单，请核对后重试。");
    }else{setWarning(state==="invalid"?"备选清单已满或内容无效。":"浏览器未能保存备选，旧记录和当前选项均保留，请重试。");}
    return false;
  }
  return <section className="glass trip-checklist manual-contingency" aria-label="应急备选地点">
    <h3>应急备选地点</h3>
    <p className="trip-checklist-note">遇到闭馆、下雨等情况前，可为已选地点准备一个同城同类别的未排入路线地点。按账号、目的地和日期仅存当前浏览器；不会加入分享、导出或实际预约。准备备选不改路线，只有确认切换才修改手动草稿。</p>
    {!enabled ? <p>请选择内置数据模式、有效的 1–7 天出行日期以及带城市的已选地点。</p> :
      <button type="button" className="btn-ghost" aria-expanded={expanded} onClick={()=>{clear();setExpanded(!expanded);if(!expanded){setCatalog(null);setCatalogError(false);setPlans(readContingencies(scope!));}}}> {expanded?"收起备选清单":"打开备选清单"} </button>}
    {enabled&&expanded&&<>
      {!valid&&<p role="status">当前路线地点 ID、分天或顺序无效，请先修正路线。</p>}
      {props.blocked&&<p>请先结束规划或处理当前提案。</p>}
      {catalogError?<p role="alert">地点目录暂时无法读取。 <button type="button" className="btn-ghost" onClick={()=>{clear();setCatalogError(false);setRetries(n=>n+1);}}>重试地点目录</button></p>:
        catalog===null?<p role="status">正在读取内置地点目录…</p>:<>
          {catalog.length===0&&<p>该目的地没有内置地点目录。</p>}
          <button type="button" className="btn-ghost" onClick={()=>{clear();setCatalog(null);setRetries(n=>n+1);}}>刷新内置地点目录</button>
        </>}
      {plans===null?<p role="alert">备选清单不可读取，未将其当作空记录。 <button type="button" className="btn-ghost" onClick={()=>{clear();setPlans(readContingencies(scope!));}}>重新读取备选</button></p>:<>
        <form className="reservation-form" onSubmit={event=>{
          event.preventDefault();clear();
          if(!available)return;
          const plan=chooseContingency(scope!,props.stops,catalog!,original,alternate);
          if(!plan){setWarning("请选择当前路线地点及可用的同城同类备选。");return;}
          const next=[...plans.filter(p=>p.original.id!==plan.original.id),plan];
          if(persist(next)){setNotice("备选已保存，当前路线不变。");setOriginal("");setAlternate("");}
        }}>
          <label htmlFor={id+"-original"}>原路线地点</label>
          <select id={id+"-original"} value={original} disabled={!available} onChange={event=>{clear();setOriginal(event.target.value);setAlternate("");}}>
            <option value="">选择原地点</option>
            {props.stops.filter(s=>s&&typeof s.id==="string").map((s,i)=><option key={s.id+":"+i} value={s.id}>第 {s.day} 天 · {s.name}</option>)}
          </select>
          <label htmlFor={id+"-alternative"}>备用地点</label>
          <select id={id+"-alternative"} disabled={!available||!choices.length} value={alternate} onChange={event=>{clear();setAlternate(event.target.value);}}>
            <option value="">选择备用地点</option>
            {choices.map(p=><option key={p.id} value={p.id}>{p.name}（{p.city} · {p.category}{p.indoor?" · "+p.indoor:""}）</option>)}
          </select>
          {available&&original&&!choices.length&&<p>此地点没有未排入路线的同城同类别内置备选。</p>}
          <div className="reservation-actions"><button type="submit" className="btn-ghost" disabled={!available||!choices.some(p=>p.id===alternate)}>保存备选 / 更新备选</button>
          <span>{plans.length}/{CONTINGENCY_LIMIT} 个备选</span></div>
        </form>
        {plans.length===0?<p>尚未准备备选地点。</p>:<ul className="trip-checklist-items reservation-items">
          {plans.map(plan=>{
            const result=available?previewContingency(scope!,props.stops,catalog!,plan):null;
            return <li key={plan.original.id}>
              <div className="reservation-summary"><strong>{plan.original.name} → {plan.alternative.name}</strong><span>{plan.original.city} · {plan.original.category}</span>
                <span>{result?"可预览第 "+result.day+" 天的替换":catalog===null?"等待目录读取":props.blocked?"规划处理中":"目前不可切换：原地点或备选不再匹配当前路线/目录"}</span></div>
              <div className="reservation-actions">
                <button type="button" className="btn-ghost" disabled={!result} onClick={()=>{
                  clear();
                  if(!sameContingencies(plans,readContingencies(scope!))){setPlans(readContingencies(scope!));setWarning("备选记录已变，请重新预览。");return;}
                  if(result)setPreview({context,plan,expected:plans,catalog:catalog!,result});
                }}>预览切换</button>
                <button type="button" className="btn-ghost" disabled={props.blocked} onClick={()=>{clear();if(persist(plans.filter(p=>p.original.id!==plan.original.id)))setNotice("已移除备选，路线不变。");}}>移除备选</button>
              </div>
            </li>;
          })}
        </ul>}
      </>}
      {warning&&<p role="alert">{warning}</p>}
      {notice&&<p role="status">{notice}</p>}
      {current&&<section className="effort-day" aria-label="备选切换预览">
        <h4>第 {current.result.day} 天 · {current.result.date}（未应用）</h4>
        <p><strong>原顺序：</strong>{current.result.before.contributions.map(x=>x.stop.name).join(" → ")}</p>
        <p><strong>新顺序：</strong>{current.result.after.contributions.map(x=>x.stop.name).join(" → ")}</p>
        <p>地点停留估算：{estimate(current.result.oldVisit,"分钟")} → {estimate(current.result.newVisit,"分钟")}</p>
        <p>地点人均费用估算：{estimate(current.result.oldCost,"元")} → {estimate(current.result.newCost,"元")}</p>
        <p>当日原始步行字段合计：{total(current.result.before.walking,"分钟")} → {total(current.result.after.walking,"分钟")}</p>
        <p>当日原始台阶字段合计：{total(current.result.before.stairs,"级")} → {total(current.result.after.stairs,"级")}</p>
        <p className="trip-checklist-note">仅内置快照与原草稿估算，不核验营业、可达性、实际路程或费用；未知不按零计算。切换保留日期、顺序和所有已保存预约，请自行核对预约；原备选记录仍可移除。</p>
        <div className="reservation-actions">
          <button type="button" className="btn-ghost" onClick={()=>{clear();setNotice("已取消切换，路线未变。");}}>取消切换</button>
          <button type="button" className="btn-run" onClick={()=>{
            if(!sameContingencies(current.expected,readContingencies(scope!))){
              clear();setPlans(readContingencies(scope!));setWarning("备选清单已变化，请重新预览。");return;
            }
            const failure=props.onApply(current.plan,current.catalog,current.context,current.expected);
            if(failure){setWarning(failure);return;}
            clear();setNotice("已切换备选并保存手动草稿，预约未改变。请重新「应用为行程」。");
          }}>确认切换到手动草稿</button>
        </div>
      </section>}
    </>}
  </section>;
}
