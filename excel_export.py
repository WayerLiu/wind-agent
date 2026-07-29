# -*- coding: utf-8 -*-
"""生成《风机登机巡检表》Excel记录表。"""
import io
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

HEADER_FILL = PatternFill(start_color="DDEBF7", end_color="DDEBF7", fill_type="solid")
ABNORMAL_FILL = PatternFill(start_color="FCE4E4", end_color="FCE4E4", fill_type="solid")
BOLD = Font(bold=True)

COLUMNS = ["风机编号", "巡检日期", "巡检人员", "巡检阶段", "序号", "检查内容", "检查结果", "缺陷备注", "照片文件名"]


def build_workbook(task):
    wb = Workbook()
    ws = wb.active
    ws.title = "风机登机巡检表"

    abnormal_count = sum(1 for i in task["itemList"] if i["status"] == "异常")
    photo_count = sum(len(i.get("photoUrls", [])) for i in task["itemList"])

    summary_rows = [
        ["风机编号", task["fanNo"], "风机型号", task["fanModel"]],
        ["巡检日期", task["inspectDate"], "巡检人员", task["inspector"]],
        ["检查项总数", task["totalItems"], "异常项数", abnormal_count],
        ["照片总数", photo_count, "任务状态", task["status"]],
    ]
    for row in summary_rows:
        ws.append(row)
    for r in ws.iter_rows(min_row=1, max_row=len(summary_rows)):
        for idx, cell in enumerate(r):
            if idx % 2 == 0:
                cell.font = BOLD

    ws.append([])
    header_row_idx = len(summary_rows) + 2
    ws.append(COLUMNS)
    for cell in ws[header_row_idx]:
        cell.font = BOLD
        cell.fill = HEADER_FILL
        cell.alignment = Alignment(horizontal="center")

    for item in task["itemList"]:
        photo_names = ";".join(item.get("photoUrls", [])) or ""
        row = [
            task["fanNo"],
            task["inspectDate"],
            task["inspector"],
            item["stage"],
            item["serialNo"],
            item["content"],
            item["status"],
            item.get("remark", ""),
            photo_names,
        ]
        ws.append(row)
        if item["status"] == "异常":
            for cell in ws[ws.max_row]:
                cell.fill = ABNORMAL_FILL

    widths = [12, 12, 10, 16, 6, 50, 8, 30, 30]
    for idx, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(idx)].width = w

    for row in ws.iter_rows(min_row=header_row_idx + 1):
        for cell in row:
            cell.alignment = Alignment(wrap_text=True, vertical="top")

    return wb


def export_to_bytes(task):
    wb = build_workbook(task)
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf
