# -*- coding: utf-8 -*-
"""风电场总览多工作表导出。"""
import io
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

HEADER_FILL = PatternFill(start_color="FBE4D5", end_color="FBE4D5", fill_type="solid")
DANGER_FILL = PatternFill(start_color="FCE4E4", end_color="FCE4E4", fill_type="solid")
BOLD = Font(bold=True)


def _style_sheet(ws):
    for cell in ws[1]:
        cell.font = BOLD
        cell.fill = HEADER_FILL
        cell.alignment = Alignment(horizontal="center")
    ws.freeze_panes = "A2"
    for column in ws.columns:
        width = min(max(max(len(str(cell.value or "")) for cell in column) + 2, 10), 34)
        ws.column_dimensions[get_column_letter(column[0].column)].width = width


def build_workbook(payload):
    workbook = Workbook()
    overview = workbook.active
    overview.title = "风机台账"
    overview.append(["风机编号", "机型", "运行状态", "上次巡检", "历史异常数"])
    status_labels = {"normal": "正常运行", "pending": "待巡检", "abnormal": "有异常", "stopped": "停机"}
    for turbine in payload.get("turbines", []):
        overview.append([turbine.get("id", ""), turbine.get("model", ""), status_labels.get(turbine.get("status"), turbine.get("status", "")), turbine.get("lastInspection", ""), turbine.get("anomalies", 0)])
        if turbine.get("status") == "abnormal":
            for cell in overview[overview.max_row]:
                cell.fill = DANGER_FILL
    _style_sheet(overview)

    schedule = workbook.create_sheet("本月巡检计划")
    schedule.append(["日期", "风机编号", "巡检类型", "负责人", "状态"])
    for task in payload.get("schedules", []):
        schedule.append([task.get("date", ""), task.get("turbineId", ""), task.get("type", ""), task.get("inspector", ""), task.get("status", "")])
    _style_sheet(schedule)

    anomalies = workbook.create_sheet("异常清单")
    anomalies.append(["风机编号", "异常数量", "状态", "更新时间"])
    for turbine in payload.get("turbines", []):
        if turbine.get("anomalies", 0):
            anomalies.append([turbine.get("id", ""), turbine.get("anomalies", 0), "待处理", turbine.get("lastInspection", "")])
    _style_sheet(anomalies)

    generation = workbook.create_sheet("发电量统计")
    generation.append(["统计月份", "累计发电量（万kWh）", "同比"])
    generation.append(["2026-07", payload.get("generation", {}).get("current", 0), f"{payload.get('generation', {}).get('yearOnYear', 0)}%"])
    _style_sheet(generation)
    output = io.BytesIO()
    workbook.save(output)
    output.seek(0)
    return output
