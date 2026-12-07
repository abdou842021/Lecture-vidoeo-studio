"use client";

import { useEffect, useRef } from "react";
import * as d3 from "d3";

export type ChartDatum = { label: string; value: number };

type Props = {
  data: ChartDatum[];
  title?: string;
  className?: string;
};

/** Accessible, responsive SVG bar chart generated with D3. */
export default function ProgrammaticChart({ data, title, className }: Props) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!host.current) return;
    const root = d3.select(host.current);
    root.selectAll("*").remove();
    const width = 900;
    const height = 440;
    const margin = { top: 28, right: 28, bottom: 72, left: 68 };
    const safeData = data.filter((item) => Number.isFinite(item.value));
    const svg = root.append("svg")
      .attr("viewBox", `0 0 ${width} ${height}`)
      .attr("role", "img")
      .attr("aria-label", title || "Bar chart")
      .style("width", "100%")
      .style("height", "auto");

    const x = d3.scaleBand()
      .domain(safeData.map((item) => item.label))
      .range([margin.left, width - margin.right])
      .padding(0.22);
    let minValue = Math.min(0, d3.min(safeData, (item) => item.value) ?? 0);
    let maxValue = Math.max(0, d3.max(safeData, (item) => item.value) ?? 0);
    if (minValue === maxValue) maxValue = minValue + 1;
    const y = d3.scaleLinear()
      .domain([minValue, maxValue])
      .nice()
      .range([height - margin.bottom, margin.top]);

    svg.append("g")
      .attr("transform", `translate(0,${height - margin.bottom})`)
      .call(d3.axisBottom(x).tickSizeOuter(0))
      .selectAll("text")
      .attr("font-size", 13)
      .attr("fill", "#52627a")
      .attr("transform", "rotate(-18)")
      .style("text-anchor", "end");

    svg.append("g")
      .attr("transform", `translate(${margin.left},0)`)
      .call(d3.axisLeft(y).ticks(5))
      .call((g) => g.select(".domain").remove())
      .call((g) => g.selectAll(".tick line").attr("stroke", "#e4eaf2"))
      .call((g) => g.selectAll(".tick text").attr("fill", "#64748b").attr("font-size", 13));

    svg.append("g")
      .selectAll("rect")
      .data(safeData)
      .join("rect")
      .attr("x", (item) => x(item.label) ?? margin.left)
      .attr("y", (item) => Math.min(y(item.value), y(0)))
      .attr("width", x.bandwidth())
      .attr("height", (item) => Math.abs(y(item.value) - y(0)))
      .attr("rx", 7)
      .attr("fill", "#5278ca");

    return () => { root.selectAll("*").remove(); };
  }, [data, title]);

  return <div className={className}>{title ? <h3>{title}</h3> : null}<div ref={host} /></div>;
}
