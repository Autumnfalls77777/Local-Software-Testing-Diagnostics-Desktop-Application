import { useEffect, useRef } from "react";
import { init, use } from "echarts/core";
import { LineChart } from "echarts/charts";
import { TooltipComponent, GridComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
use([LineChart, TooltipComponent, GridComponent, SVGRenderer]);
export function Chart({
  values,
  labels,
  unit,
}: {
  values: number[];
  labels: string[];
  unit: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current!,
      chart = init(node, undefined, { renderer: "svg" });
    chart.setOption({
      animation: false,
      grid: { top: 14, right: 30, left: 50, bottom: 30 },
      tooltip: { trigger: "axis", renderMode: "richText" },
      xAxis: {
        type: "category",
        data: labels,
        axisLabel: { color: "#859094", hideOverlap: true },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        min: 0,
        max: unit === "%" ? 100 : undefined,
        splitNumber: 4,
        axisLabel: { color: "#859094", formatter: "{value}" + unit },
        splitLine: { lineStyle: { color: "#86939025" } },
      },
      series: [
        {
          type: "line",
          data: values,
          showSymbol: values.length < 20,
          symbolSize: 7,
          color: "#8bcc60",
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: "#96e26155" },
                { offset: 1, color: "#96e26100" },
              ],
            },
          },
        },
      ],
    });
    const obs = new ResizeObserver(() => chart.resize());
    obs.observe(node);
    return () => {
      obs.disconnect();
      chart.dispose();
    };
  }, [values, labels, unit]);
  return <div ref={ref} style={{ height: 205 }} />;
}
