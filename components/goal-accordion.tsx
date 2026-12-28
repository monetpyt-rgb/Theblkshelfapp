"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import "./shelflings.css";

type Props = {
  label: string;
  heading: ReactNode;
  summary: ReactNode;
  children: ReactNode;
  showLabel?: string;
  hideLabel?: string;
  bodyClassName?: string;
  initialExpanded?: boolean;
};

/** Layout only: children remain mounted, even when the panel is collapsed. */
export function GoalAccordion({label,heading,summary,children,showLabel="View Goals",hideLabel="Hide Goals",bodyClassName="",initialExpanded=false}:Props) {
  const [expanded,setExpanded]=useState(initialExpanded);
  const contentId=useId();
  const action=expanded?hideLabel:showLabel;
  return <div className="ga-accordion">
    <div className="ga-heading">
      <div className="ga-title">{heading}</div>
      <button type="button" className="ga-toggle" aria-expanded={expanded} aria-controls={contentId} aria-label={action+" — "+label} onClick={()=>setExpanded(value=>!value)}>
        <span>{action}</span><ChevronDown size={17} className="ga-chevron" aria-hidden="true"/>
      </button>
    </div>
    <div className="ga-summary-grid" data-visible={!expanded} aria-hidden={expanded}>
      <div className="ga-clip"><div className="ga-summary">{summary}</div></div>
    </div>
    <div className="ga-content-grid" id={contentId} data-visible={expanded} aria-hidden={!expanded} inert={!expanded}>
      <div className="ga-clip"><div className={"ga-content "+bodyClassName}>{children}</div></div>
    </div>
  </div>;
}
