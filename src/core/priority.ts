import type { Finding } from "./visual";
import type { differences } from "./closeup";
import { near } from "./structure";

export const priorities = ["P0", "P1", "P2"] as const;
export type Priority = (typeof priorities)[number];
export const filters = [
  { label: "全部", levels: priorities },
  { label: "仅看 P0+P1", levels: priorities.slice(0, 2) },
  ...priorities.map((level) => ({ label: level, levels: [level] })),
];
export function prioritySummary(items: { priority: Priority }[]) {
  return priorities
    .map(
      (level) =>
        level + " " + items.filter((f) => f.priority === level).length + " 项",
    )
    .join(" · ");
}

// Classify the original claim before grouping. A different active item does
// not invalidate a separate finding about the same navigation row's padding.
export function contextReason({ title, advice }: Finding) {
  const text = title + " " + advice;
  const observation = text.split(/建议|请核对/)[0];
  const switchState =
    /选中.{1,24}(?:实测|不同|不一致)|选中与未选中|未选中状态|页面(不同|不一致)|相同页面状态|相同页面层级|当前页面不同/.test(
      text,
    );
  if (
    !switchState &&
    /样式|颜色|背景色|圆角|尺寸|对比度|布局|高亮缺失|字号|字重|边距|间距|同一选中/.test(
      observation,
    )
  )
    return;
  if (
    /遮挡|截断|溢出|重叠|错位|无法点击|移至|按钮|控件|复选框|入口|缺失|被删除/.test(
      title,
    ) ||
    /遮挡|截断|溢出|重叠|错位|无法点击|不可点击/.test(observation)
  )
    return;
  if (
    /字号|字重|字体|边距|间距|留白|宽度|高度|尺寸|圆角|外形|样式|颜色|背景色|对齐|边框|顺序|位置|裁切/.test(
      title,
    )
  )
    return;

  if (
    /选中项|选中状态|当前选中|激活项|高亮项|选中页面|路由(状态|不同|差异|不一致)/.test(
      observation,
    ) ||
    switchState ||
    (/面包屑|当前路径|页面标题|标题高亮/.test(title) &&
      /文案|内容|路径不同|切换|页面状态|路由|不同|差异/.test(text))
  )
    return "页面状态";

  if (
    /文件夹?(列表|名称|名|内容)|列表(行|内容|辅助信息)|时间戳|更新时间|创建时间|用户名|昵称|头像|用户名称|数量|条数|计数|动态数据|业务数据|示例数据|示例文案|假文案/.test(
      observation,
    ) &&
    !/字段缺失|头像缺失|缺少头像|格式|图标缺失|样式|布局|排版|字体|边距|间距|圆角|字号|字重|颜色|对齐|按钮|列宽|行高|容器|导航|对调|排列|固定文案|图标数量|列数/.test(
      observation,
    )
  )
    return "业务内容";
}

type Rows = ReturnType<typeof differences>["rows"];
export function rank(f: Finding, rows: Rows) {
  const text = (f.title + "\n" + f.advice)
    .split("\n")
    .map((line) => line.split(/建议|请核对/)[0])
    .join(" ");
  const control =
    /按钮|主操作|入口|搜索框|输入框|导航栏|工具栏|核心控件|提交|主导航/.test(
      text,
    );
  const structural =
    /遮挡|遮住|被截断|截断|溢出|重叠|无法点击|不可点击|无法操作/.test(
      text.replace(
        /(?:无|没有|未发生|未见|避免|防止)(?:明显)?(?:遮挡|截断|溢出|重叠)/g,
        "",
      ),
    ) ||
    (control &&
      /错位|移区|移至|移到|移入|移出|[变改].{0,10}下拉|交互形态改变|位置互换|主次对调|通[宽栏].{0,16}窄/.test(
        text,
      )) ||
    /(?:按钮|入口|搜索框|输入框|导航栏|工具栏|核心控件|主操作)(?:整体|完全)?(?:缺失|消失|丢失|不见|未显示|缺少)|(?:缺少|缺失|未显示|不见了)(?:主|核心|提交|确认|主要)?(?:按钮|入口|搜索框|输入框|导航栏|工具栏|控件)/.test(
      text,
    );
  // Only reported deltas count. Unknown values and matching measurements never boost a card.
  const numeric = rows.some((r) => Number.isFinite(parseFloat(r.delta)));
  const significant =
    rows.some((r) => {
      const delta = Math.abs(parseFloat(r.delta));
      if (["文案", "字重", "行高", "图标数量"].includes(r.label)) return true;
      if (r.label === "宽度") {
        const base = parseFloat(r.design);
        return delta >= 12 || (Number.isFinite(base) && base > 0 && base <= 48 && delta >= 4);
      }
      if (r.label === "高度") return delta >= 4;
      if (r.label === "字号" || r.label === "圆角") return delta > 0;
      if (r.label === "背景色") {
        const color = r.actual.replace(/^≈\s*/, "");
        // A clear channel shift is stronger evidence than a subtle shade difference.
        return (
          [r.design, color].every((v) => /^#[0-9a-f]{6}$/i.test(v)) &&
          !near(r.design, color, 48)
        );
      }
      return delta >= 12 && /位置|间距|边距/.test(r.label);
    }) ||
    /(?:蓝|深|黑|彩色)底.{0,22}白底|白底.{0,22}(?:蓝|深|黑)底|(?:底色|背景色|填充色)反转|(?:字号|圆角)(?:偏大|偏小|明显|大了|小了|(?:相差|差)\s*\d)|(?:字号|圆角).{0,12}\d+\s*px.{0,10}\d+\s*px|直角.{0,28}圆角|圆角.{0,28}直角/.test(
      text,
    );
  const priority: Priority = structural ? "P0" : significant ? "P1" : "P2";
  return { priority, numeric };
}
