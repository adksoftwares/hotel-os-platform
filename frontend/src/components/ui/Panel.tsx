"use client";
import React,{ReactNode} from "react";
interface PanelProps { title?:string; description?:string; action?:ReactNode; children:ReactNode; className?:string; noPadding?:boolean; }
export function Panel({title,description,action,children,className="",noPadding=false}:PanelProps) {
 return <section className={`hotel-panel ${noPadding?"!p-0":""} ${className}`}>
  {(title||action||description)&&<div className={`mb-4 border-b border-slate-100 pb-3 ${noPadding?"px-4 pt-4":""}`}>
   {(title||action)&&<div className="flex items-start justify-between gap-3">{title&&<h2 className="hotel-panel-title">{title}</h2>}{action&&<div className="shrink-0">{action}</div>}</div>}
   {description&&<p className="mt-1 text-xs leading-relaxed text-slate-500">{description}</p>}
  </div>}
  {children}
 </section>;
}
