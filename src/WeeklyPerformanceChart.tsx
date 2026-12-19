import React from 'react';
import {smoothLinePath} from './weekly-performance.js';

type DailyTotal = {label:string;total:number};

export default function WeeklyPerformanceChart({days,max}:{days:DailyTotal[];max:number}) {
  const width=720;
  const top=24;
  const bottom=158;
  const left=44;
  const right=12;
  const span=width-left-right;
  const points=days.map((day,index)=>({
    x:left+(days.length>1?span*index/(days.length-1):span/2),
    y:bottom-(day.total/max)*(bottom-top)
  }));
  const line=smoothLinePath(points);
  const area=points.length?`${line} L ${points[points.length-1].x} ${bottom} L ${points[0].x} ${bottom} Z`:'';
  const peak=Math.max(0,...days.map(({total})=>total));
  const description=days.map(({label,total})=>`${label}: ₹${total.toLocaleString('en-IN')}`).join('; ');

  return <div className="plot weekly-curve">
    <svg className="weekly-svg" viewBox="0 0 720 200" role="img" aria-label={`Weekly invoice totals. ${description}`}>
      <title>Daily invoiced rental totals this week</title>
      {[top,(top+bottom)/2,bottom].map(y=><line key={y} className="weekly-grid" x1={left} x2={width-right} y1={y} y2={y}/>)}
      <text className="weekly-axis-label" x="0" y={top+4}>₹{max.toLocaleString('en-IN')}</text>
      <text className="weekly-axis-label" x="0" y={bottom+4}>₹0</text>
      {area&&<path className="weekly-area" d={area}/>}
      {line&&<path className="weekly-line" d={line}/>}
      {points.map((point,index)=><g key={days[index].label}>
        <circle className={days[index].total===peak&&peak>0?'weekly-point peak':'weekly-point'} cx={point.x} cy={point.y} r="4"/>
        <text className="weekly-day-label" x={point.x} y="190">{days[index].label}</text>
        <title>{days[index].label}: ₹{days[index].total.toLocaleString('en-IN')}</title>
      </g>)}
    </svg>
  </div>;
}
