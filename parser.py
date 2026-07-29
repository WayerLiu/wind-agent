# -*- coding: utf-8 -*-
"""解析《明阳MY2.0-121型风机登机巡检作业指导书》docx为结构化巡检模板。"""
import os
import re
from docx import Document
from docx.oxml.ns import qn

from task_packages import build_task_packages

DOCX_PATH = os.path.join(
    os.path.dirname(__file__),
    "明阳MY2.0MW-121型风机登机巡检作业指导书 - 副本.docx",
)
TEMPLATE_IMAGE_DIR = os.path.join(os.path.dirname(__file__), "static", "template_images")

STEP_TABLE_HEADER = ["步骤", "动作", "操作分解", "描述"]


def _paragraph_has_drawing(paragraph):
    drawings = paragraph._element.findall(".//" + qn("w:drawing"))
    return len(drawings) > 0


def _extract_paragraph_image_rids(paragraph, document):
    """提取段落内嵌图片的 relationship id 列表。"""
    rids = []
    blips = paragraph._element.findall(".//" + qn("a:blip"))
    for blip in blips:
        rid = blip.get(qn("r:embed"))
        if rid:
            rids.append(rid)
    return rids


def _save_illustration_images(rids, document, stage_no, para_idx):
    """将示意图落盘到 static/template_images，返回可访问的静态路径列表。"""
    os.makedirs(TEMPLATE_IMAGE_DIR, exist_ok=True)
    saved = []
    for i, rid in enumerate(rids):
        try:
            part = document.part.rels[rid].target_part
        except KeyError:
            continue
        ext = part.content_type.split("/")[-1]
        ext = "jpg" if ext == "jpeg" else ext
        fname = f"s{stage_no}-p{para_idx}-{i}.{ext}"
        fpath = os.path.join(TEMPLATE_IMAGE_DIR, fname)
        if not os.path.exists(fpath):
            with open(fpath, "wb") as f:
                f.write(part.blob)
        saved.append(f"/static/template_images/{fname}")
    return saved


def _find_step_table(document):
    for table in document.tables:
        if not table.rows:
            continue
        header_cells = [c.text.strip() for c in table.rows[0].cells[:4]]
        if header_cells == STEP_TABLE_HEADER:
            return table
    raise ValueError("未在文档中找到操作步骤表（表头应为 步骤|动作|操作分解|描述）")


def parse_document(docx_path=DOCX_PATH):
    document = Document(docx_path)
    table = _find_step_table(document)

    stages = []
    current_stage_no = 0
    last_named_stage_no = 0

    for row in table.rows[1:]:
        cells = row.cells
        step_text = cells[0].text.strip()
        action_text = cells[1].text.strip()
        breakdown_cell = cells[2]

        if step_text:
            m = re.search(r"\d+", step_text)
            current_stage_no = int(m.group()) if m else last_named_stage_no + 1
            stage_name = action_text or f"阶段{current_stage_no}"
            last_named_stage_no = current_stage_no
        else:
            current_stage_no = last_named_stage_no + 1
            stage_name = action_text or "收尾流程"
            last_named_stage_no = current_stage_no

        # 实测发现描述列几乎每行都嵌有图解性图片（非"必须现场拍照"信号），
        # 故不再据此自动判定必拍照，统一默认false，由预览页人工勾选。
        items = []
        serial_no = 0
        for para_idx, paragraph in enumerate(breakdown_cell.paragraphs):
            text = paragraph.text.strip()
            has_image = _paragraph_has_drawing(paragraph)
            if not text and not has_image:
                continue
            if not text and has_image:
                # 纯图片段落，没有独立文字内容，作为示意图挂在阶段级别，不生成单独检查项
                continue

            serial_no += 1
            illustration_urls = []
            if has_image:
                rids = _extract_paragraph_image_rids(paragraph, document)
                illustration_urls = _save_illustration_images(
                    rids, document, current_stage_no, para_idx
                )

            items.append(
                {
                    "itemId": f"s{current_stage_no}-{serial_no}",
                    "stageNo": current_stage_no,
                    "stageName": stage_name,
                    "serialNo": serial_no,
                    "content": text,
                    "needPhoto": False,
                    "illustrationImages": illustration_urls,
                }
            )

        if not items:
            continue

        stages.append(
            {
                "stageNo": current_stage_no,
                "stageName": stage_name,
                "itemCount": len(items),
                "items": items,
            }
        )

    total_items = sum(s["itemCount"] for s in stages)
    return {
        "stages": stages,
        "totalStages": len(stages),
        "totalItems": total_items,
        "taskPackages": build_task_packages(stages),
    }


if __name__ == "__main__":
    import json

    result = parse_document()
    print(f"阶段数: {result['totalStages']}, 检查项总数: {result['totalItems']}")
    for s in result["stages"]:
        print(f"  {s['stageNo']:>2} {s['stageName']:<12} {s['itemCount']}项")
    print(json.dumps(result, ensure_ascii=False, indent=2)[:2000])
