"use client";
import React, { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
interface BreadcrumbItem { label:string; href?:string; }
interface PageHeaderProps { title:string; description?:string; breadcrumbs?:BreadcrumbItem[]; action?:ReactNode; badge?:ReactNode; }
export function PageHeader({title,description,breadcrumbs,action,badge}:PageHeaderProps) {
 return <header className="hotel-page-header">
  <div className="min-w-0">
   {breadcrumbs && breadcrumbs.length>0 && <nav aria-label="Breadcrumb" className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-400">
    {breadcrumbs.map((crumb,idx)=><React.Fragment key={`${crumb.label}-${idx}`}>{idx>0&&<ChevronRight className="h-3 w-3 text-slate-300"/>}{crumb.href?<Link href={crumb.href} className="transition-colors hover:text-[#1b7772]">{crumb.label}</Link>:<span className="font-semibold text-slate-600" aria-current="page">{crumb.label}</span>}</React.Fragment>)}
   </nav>}
   <div className="flex flex-wrap items-center gap-3"><h1 className="hotel-page-title">{title}</h1>{badge}</div>
   {description&&<p className="hotel-page-description">{description}</p>}
  </div>
  {action&&<div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
 </header>;
}
