# -*- coding: utf-8 -*-
"""按现场巡检路线组织检查项，不复制检查项业务状态。"""

EXPECTED_ITEM_COUNT = 109

PACKAGE_DEFINITIONS = (
    {
        "packageId": "tower-entry",
        "order": 1,
        "name": "塔外与登塔准备",
        "location": "塔外及塔筒入口",
        "stageNos": [1],
    },
    {
        "packageId": "tower-electrical",
        "order": 2,
        "name": "塔筒与塔基电气",
        "location": "塔筒及塔基电气区",
        "stageNos": [2, 3, 4],
    },
    {
        "packageId": "nacelle-auxiliary",
        "order": 3,
        "name": "机舱辅助系统",
        "location": "机舱辅助设备区",
        "stageNos": [5, 6, 7],
    },
    {
        "packageId": "drive-train",
        "order": 4,
        "name": "传动链",
        "location": "主轴、齿轮箱及发电机区",
        "stageNos": [8, 9, 10, 11],
    },
    {
        "packageId": "hub-pitch",
        "order": 5,
        "name": "轮毂与变桨",
        "location": "轮毂及变桨系统",
        "stageNos": [12, 13],
    },
    {
        "packageId": "closeout",
        "order": 6,
        "name": "收尾确认",
        "location": "机舱、塔筒及离场确认",
        "stageNos": [14],
    },
)


def _validate_source_records(records):
    if len(records) != EXPECTED_ITEM_COUNT:
        raise ValueError(
            f"任务包生成失败：检查项应为 {EXPECTED_ITEM_COUNT} 条，实际为 {len(records)} 条"
        )

    item_ids = [record.get("itemId") for record in records]
    if any(not item_id for item_id in item_ids):
        raise ValueError("任务包生成失败：存在缺少 itemId 的检查项")
    if len(set(item_ids)) != len(item_ids):
        duplicates = sorted(
            item_id for item_id in set(item_ids) if item_ids.count(item_id) > 1
        )
        raise ValueError(f"任务包生成失败：检查项 itemId 重复：{', '.join(duplicates)}")
    return item_ids


def _build_packages(records, stage_names):
    source_item_ids = _validate_source_records(records)
    source_stage_nos = {record.get("stageNo") for record in records}
    expected_stage_nos = {
        stage_no
        for definition in PACKAGE_DEFINITIONS
        for stage_no in definition["stageNos"]
    }

    missing = expected_stage_nos - source_stage_nos
    extra = source_stage_nos - expected_stage_nos
    if missing:
        raise ValueError(
            f"任务包生成失败：缺少阶段 {', '.join(str(no) for no in sorted(missing))}"
        )
    if extra:
        raise ValueError(
            f"任务包生成失败：存在未分配阶段 {', '.join(str(no) for no in sorted(extra))}"
        )

    packages = []
    for definition in PACKAGE_DEFINITIONS:
        stage_no_set = set(definition["stageNos"])
        item_ids = [
            record["itemId"]
            for record in records
            if record["stageNo"] in stage_no_set
        ]
        package = dict(definition)
        package["stageNames"] = [stage_names[stage_no] for stage_no in definition["stageNos"]]
        package["itemIds"] = item_ids
        packages.append(package)

    packaged_item_ids = [item_id for package in packages for item_id in package["itemIds"]]
    if packaged_item_ids != source_item_ids:
        raise ValueError("任务包生成失败：任务包未按源顺序完整覆盖检查项")
    if len(set(packaged_item_ids)) != len(packaged_item_ids):
        raise ValueError("任务包生成失败：检查项被重复分配")
    return packages


def build_task_packages(stages):
    """从模板 stages 生成任务包。"""
    stage_names = {}
    records = []
    for stage in stages:
        stage_no = stage.get("stageNo")
        if stage_no in stage_names:
            raise ValueError(f"任务包生成失败：阶段编号 {stage_no} 重复")
        stage_names[stage_no] = stage.get("stageName") or f"阶段{stage_no}"
        records.extend(stage.get("items") or [])
    return _build_packages(records, stage_names)


def build_task_packages_from_items(item_list):
    """从历史任务 itemList 补建任务包快照。"""
    stage_names = {}
    for item in item_list:
        stage_no = item.get("stageNo")
        stage_names.setdefault(stage_no, item.get("stage") or f"阶段{stage_no}")
    return _build_packages(item_list, stage_names)
