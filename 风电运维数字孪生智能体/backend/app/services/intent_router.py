"""意图路由器（Intent Router）
================================

职责：接收 /api/agent/chat 的请求，先做**意图识别**，再把请求**分发**到对应的
业务 handler。每个 handler 目前用工业伪代码 + 模拟数据实现，并在注释中标注
未来如何替换为真实算力（LangChain / 向量库 / 视觉识别 API）。

分层设计：
    router (HTTP)  ->  AgentService (provider 编排)  ->  IntentRouter (业务分发)
                                                            ├─ handle_maintenance_manual  (RAG)
                                                            ├─ handle_scada_rca           (时序降噪)
                                                            └─ handle_blade_report        (视觉缺陷)

每个 handler 返回 (markdown_text, structured_dict)：
    - markdown_text  给前端 ChatGPT 气泡直接渲染
    - structured_dict 放进 ChatResponse.metadata，供前端做表格/图表/工单联动

── 未来如何接入真实算力 ────────────────────────────────────────────────
本文件所有 `# TODO(real)` 注释标出了 pseudo-code 与真实 SDK 的替换点。
典型做法是把 IntentRouter 改造成 LangChain 的 Router Chain / LangGraph 节点：
    · 意图识别   -> LLMRouterChain 或一个带 function-calling 的分类节点
    · RAG        -> LangChain RetrievalQA + VectorStore(Milvus/PGVector/FAISS)
    · SCADA RCA  -> 自定义 Tool 包裹时序库查询 + 因果聚类，再交 LLM 归纳
    · 叶片报告   -> 自定义 Tool 调用视觉检测微服务，LLM 负责分级话术
"""
from __future__ import annotations

import logging
from typing import Any, Dict, Tuple

from app.models.agent import (
    BladeDefect,
    BladeInspectionReport,
    DataSiloMetadata,
    DataSourceAlign,
    GearboxWarningMetadata,
    Intent,
    OffshoreLogisticsMetadata,
    PitchYawDegradationMetadata,
    PowerForecastPoint,
    PowerPredictionMetadata,
    RagCitation,
    SafetyAlertMetadata,
    SafetyViolation,
    ScadaRootCause,
    SpectrumBand,
    SuspectPoint,
    TimeSeriesPoint,
    WeatherWindowDay,
)
from app.models.turbine import GeoCoordinate
from app.models.chat import ChatRequest

logger = logging.getLogger(__name__)

# 意图关键词表：无显式 action 时的兜底识别。
# TODO(real): 关键词匹配仅为 MVP。生产环境应替换为 LLM 分类：
#   from langchain.chains.router import LLMRouterChain
#   或使用 function-calling / 小模型 zero-shot 分类，提升泛化能力。
_INTENT_KEYWORDS: Dict[Intent, tuple[str, ...]] = {
    Intent.MAINTENANCE_MANUAL: ("手册", "维护", "保养", "作业指导", "sop", "规程"),
    Intent.SCADA_RCA: ("告警", "根因", "scada", "报警", "故障原因", "泛滥"),
    Intent.BLADE_REPORT: ("叶片", "缺陷", "裂纹", "损伤", "巡检", "巡查"),
    # —— Task 2 新增 6 大痛点 ——
    Intent.SAFETY_CONTROL: ("安监", "安全带", "高空", "违规", "安全帽", "安全管控", "监控识别"),
    Intent.PITCH_YAW_DEGRADATION: ("偏航", "变桨", "劣化", "偏差", "对风", "桨距劣化", "yaw", "pitch"),
    Intent.POWER_PREDICTION: ("功率预测", "弃风", "发电预测", "电量", "预测功率", "限电", "消纳"),
    Intent.GEARBOX_WARNING: ("齿轮箱", "主轴承", "振动", "频谱", "早期预警", "轴承"),
    Intent.DATA_SILO: ("数据孤岛", "异构", "数据对齐", "打通", "集成", "erp", "跨系统"),
    Intent.OFFSHORE_LOGISTICS: ("天气窗口", "适航", "出海", "船只", "排程", "海况", "波高"),
}


class IntentRouter:
    """意图识别 + 业务分发。"""

    # ------------------------------------------------------------------ #
    # 1) 意图识别
    # ------------------------------------------------------------------ #
    def detect_intent(self, req: ChatRequest) -> Intent:
        """优先采用前端显式 action；否则回退关键词识别。

        TODO(real): 替换为 LLM 意图分类。示意：
            template = "判断用户问题属于以下哪类意图：{intents}\\n问题：{q}"
            intent = await llm_router.ainvoke({"q": req.message, ...})
        """
        if req.action:
            try:
                return Intent(req.action.lower())
            except ValueError:
                logger.warning("未知 action=%s，回退关键词识别", req.action)

        # 按"命中关键词数量"打分，取得分最高的意图（并列时取更具体/靠后者），
        # 避免多意图共享词（如 scada 同时出现在 SCADA-RCA 与数据孤岛问句）时误判。
        text = req.message.lower()
        best_intent, best_score = Intent.GENERAL, 0
        for intent, keywords in _INTENT_KEYWORDS.items():
            score = sum(1 for k in keywords if k in text)
            if score >= best_score and score > 0:
                best_intent, best_score = intent, score
        return best_intent

    # ------------------------------------------------------------------ #
    # 分发入口
    # ------------------------------------------------------------------ #
    def route(self, req: ChatRequest) -> Tuple[Intent, str, Dict[str, Any]]:
        """返回 (intent, markdown_text, structured_metadata)。"""
        intent = self.detect_intent(req)
        ctx = req.context_id

        if intent is Intent.MAINTENANCE_MANUAL:
            text, meta = self.handle_maintenance_manual(req.message, ctx)
        elif intent is Intent.SCADA_RCA:
            text, meta = self.handle_scada_rca(req.message, ctx)
        elif intent is Intent.BLADE_REPORT:
            text, meta = self.handle_blade_report(req.message, ctx)
        elif intent is Intent.SAFETY_CONTROL:
            text, meta = self.handle_safety_control(req.message, ctx)
        elif intent is Intent.PITCH_YAW_DEGRADATION:
            text, meta = self.handle_pitch_yaw_degradation(req.message, ctx)
        elif intent is Intent.POWER_PREDICTION:
            text, meta = self.handle_power_prediction(req.message, ctx)
        elif intent is Intent.GEARBOX_WARNING:
            text, meta = self.handle_gearbox_warning(req.message, ctx)
        elif intent is Intent.DATA_SILO:
            text, meta = self.handle_data_silo(req.message, ctx)
        elif intent is Intent.OFFSHORE_LOGISTICS:
            text, meta = self.handle_offshore_logistics(req.message, ctx, req.farm_id)
        else:
            text, meta = self.handle_general(req.message, ctx)

        meta["intent"] = intent.value
        return intent, text, meta

    # ================================================================== #
    # 2) 查阅维护手册 —— RAG 专家知识检索
    # ================================================================== #
    def handle_maintenance_manual(
        self, query: str, context_id: str | None
    ) -> Tuple[str, Dict[str, Any]]:
        """基于向量数据库的 RAG 检索流程（伪代码）。

        ┌── 真实 RAG 管线（伪代码，标注对接点） ───────────────────────────┐
        │ 1. 查询向量化                                                     │
        │      # TODO(real):                                               │
        │      # from langchain_openai import OpenAIEmbeddings             │
        │      # emb = OpenAIEmbeddings(model="text-embedding-3-large")    │
        │      # query_vec = emb.embed_query(query)                        │
        │                                                                  │
        │ 2. 向量库相似度检索（Milvus / PGVector / FAISS）                  │
        │      # from langchain_community.vectorstores import Milvus       │
        │      # store = Milvus(embedding=emb, collection_name="wt_manual")│
        │      # docs = store.similarity_search_with_score(query, k=3)     │
        │      #   -> 返回 [(Document, score), ...]                        │
        │                                                                  │
        │ 3. 重排序 + 拼接上下文，交 LLM 生成带引用的回答                    │
        │      # from langchain.chains import RetrievalQA                  │
        │      # qa = RetrievalQA.from_chain_type(llm, retriever=...)      │
        │      # answer = qa.invoke({"query": query})                     │
        └──────────────────────────────────────────────────────────────────┘
        以下为 MOCK：返回固定命中条目与拼装文本。
        """
        target = context_id or "全场设备"

        # --- MOCK: 模拟向量检索命中 top-k 条目 ---
        citations = [
            RagCitation(title="变桨轴承润滑周期", section="6.2.1",
                        source="《整机维护手册 v3.2》P128", score=0.91),
            RagCitation(title="桨距角标定流程", section="6.4.3",
                        source="《变桨系统手册》P54", score=0.88),
            RagCitation(title="后备电源电容检测", section="8.1.2",
                        source="《电气分册》P77", score=0.83),
        ]

        rows = "\n".join(
            f"| {c.title} | {c.section} | {c.source} | {c.score:.2f} |"
            for c in citations
        )
        text = (
            f"## 📖 维护手册检索 · {target}\n\n"
            f"向量库检索命中 **{len(citations)}** 条相关条目（按相似度排序）：\n\n"
            "| 条目 | 章节 | 来源 | 相似度 |\n"
            "| --- | --- | --- | ---: |\n"
            f"{rows}\n\n"
            "**推荐作业步骤：**\n"
            "1. 断电挂牌，确认变桨处于安全锁定位\n"
            "2. 按 6.4.3 执行三桨叶零位标定\n"
            "3. 记录标定偏差并回填 CMS 工单\n\n"
            "> RAG 检索 · 引用来源可溯，置信度均 ≥ 0.83。"
        )
        meta = {"rag_citations": [c.model_dump() for c in citations]}
        return text, meta

    # ================================================================== #
    # 3) SCADA 根因分析 —— 时序数据拓扑降噪
    # ================================================================== #
    def handle_scada_rca(
        self, query: str, context_id: str | None
    ) -> Tuple[str, Dict[str, Any]]:
        """将零散告警聚合为「核心故障现象 + 建议排查点」结构化 JSON。

        ┌── 真实告警降噪管线（伪代码） ─────────────────────────────────────┐
        │ 1. 拉取时序告警窗口                                                │
        │      # TODO(real): 从时序库读取近 N 分钟告警                        │
        │      # raw = tsdb.query("SELECT * FROM alarms WHERE turbine=? ...")│
        │                                                                    │
        │ 2. 拓扑/因果降噪：按设备拓扑与时间因果聚类，抑制衍生告警            │
        │      # 手法：告警泛洪抑制(flood suppression) + 因果图(root-cause   │
        │      #       graph) + 时间窗关联。可用 networkx 构因果图或规则引擎  │
        │      # clusters = causal_cluster(raw, topology=wt_topology)        │
        │                                                                    │
        │ 3. LLM 归纳：把主导告警簇交 LLM 生成人类可读结论                    │
        │      # from langchain.prompts import ChatPromptTemplate            │
        │      # summary = (prompt | llm).invoke({"clusters": clusters})     │
        └────────────────────────────────────────────────────────────────────┘
        以下为 MOCK：用固定原始告警演示「多条 -> 一条根因」的降噪聚合。
        """
        # --- MOCK: 模拟一批零散的原始告警 ---
        raw_alarms = [
            {"code": "PT_101", "desc": "2#桨距角偏差", "ts": "08:12:03"},
            {"code": "PT_101", "desc": "2#桨距角偏差", "ts": "08:12:05"},
            {"code": "PW_204", "desc": "功率曲线偏离", "ts": "08:12:06"},
            {"code": "PW_204", "desc": "功率曲线偏离", "ts": "08:12:09"},
            {"code": "GB_330", "desc": "齿轮箱油温波动", "ts": "08:12:15"},
            # …真实场景可能是数百条…
        ]

        # --- 拓扑降噪（此处用简单聚类模拟因果收敛）---
        # TODO(real): 替换为真实因果聚类 / 规则引擎输出
        aggregated = self._collapse_alarms(raw_alarms)

        rca = ScadaRootCause(
            context_id=context_id,
            raw_alarm_count=247,  # 模拟真实窗口内的原始告警总量
            aggregated_alarm_count=len(aggregated),
            core_phenomenon="2# 桨叶桨距角持续偏差，诱发功率曲线偏离与载荷告警连锁",
            root_cause="变桨系统 2# 桨距角传感器漂移",
            confidence=0.94,
            suspect_points=[
                SuspectPoint(component="变桨控制器", action="切除2#桨距角反馈并切换冗余通道",
                             priority="high"),
                SuspectPoint(component="桨距角传感器", action="现场标定，必要时更换",
                             priority="high"),
                SuspectPoint(component="整机运行策略", action="降容至70%运行，规避超速载荷",
                             priority="medium"),
            ],
        )

        sp_rows = "\n".join(
            f"| {s.component} | {s.action} | {s.priority} |" for s in rca.suspect_points
        )
        text = (
            f"## 🚨 SCADA 根因分析 · {context_id or '全场'}\n\n"
            f"原始告警 **{rca.raw_alarm_count}** 条，经拓扑降噪收敛为 "
            f"**{rca.aggregated_alarm_count}** 个根因（置信度 {rca.confidence:.2f}）。\n\n"
            f"**核心故障现象：** {rca.core_phenomenon}\n\n"
            f"**判定根因：** {rca.root_cause}\n\n"
            "**建议排查点：**\n\n"
            "| 部件 | 动作 | 优先级 |\n"
            "| --- | --- | --- |\n"
            f"{sp_rows}\n\n"
            f"> 告警收敛率 {rca.raw_alarm_count}→{rca.aggregated_alarm_count}，"
            "预计减少无效工单 98%。"
        )
        # 结构化 JSON 一并返回给前端
        meta = {"scada_rca": rca.model_dump()}
        return text, meta

    @staticmethod
    def _collapse_alarms(raw: list[dict]) -> list[dict]:
        """按告警 code 去重聚合，模拟拓扑/因果降噪。

        TODO(real): 用真实因果图算法替换。此处仅按 code 折叠并计数。
        """
        buckets: Dict[str, dict] = {}
        for a in raw:
            b = buckets.setdefault(a["code"], {"code": a["code"], "desc": a["desc"], "count": 0})
            b["count"] += 1
        # 仅保留主导告警簇（数量最多的那一类）作为收敛根因
        dominant = max(buckets.values(), key=lambda x: x["count"])
        return [dominant]

    # ================================================================== #
    # 4) 生成叶片巡检报告 —— 视觉缺陷识别
    # ================================================================== #
    def handle_blade_report(
        self, query: str, context_id: str | None
    ) -> Tuple[str, Dict[str, Any]]:
        """模拟对接无人机图像识别 API，返回含损伤定级的报告。

        ┌── 真实视觉识别管线（伪代码） ─────────────────────────────────────┐
        │ 1. 拉取无人机巡检图像                                              │
        │      # images = drone_api.fetch_images(mission_id)                 │
        │                                                                    │
        │ 2. 调用视觉缺陷检测模型（YOLO/自研分割模型 或 云端视觉 API）        │
        │      # TODO(real):                                                 │
        │      # dets = vision_api.detect(images)   # 框+类别+尺寸像素        │
        │      # defects = calibrate_size(dets, cam_intrinsics)  # 像素->cm  │
        │                                                                    │
        │ 3. 按缺陷类型+尺寸做损伤定级（规则/标准 DNV-GL）                    │
        │      # level = grade_defect(defect_type, size_cm)                  │
        │                                                                    │
        │ 4. （可选）LLM 生成检修话术与工单摘要                              │
        │      # summary = (prompt | llm).invoke({"defects": defects})       │
        └────────────────────────────────────────────────────────────────────┘
        以下为 MOCK：返回固定缺陷清单与分级。
        """
        # --- MOCK: 模拟视觉识别输出（含尺寸与分级）---
        report = BladeInspectionReport(
            context_id=context_id,
            image_count=312,
            defects=[
                BladeDefect(defect_id="D-01", blade="1#", position_m=32.0,
                            defect_type="前缘腐蚀", size_desc="腐蚀面积 15cm²",
                            level=2, confidence=0.93),
                BladeDefect(defect_id="D-02", blade="2#", position_m=18.0,
                            defect_type="涂层剥落", size_desc="剥落 8cm",
                            level=1, confidence=0.87),
                BladeDefect(defect_id="D-03", blade="2#", position_m=58.0,
                            defect_type="雷击裂纹", size_desc="裂纹 2cm",
                            level=3, confidence=0.96),
                BladeDefect(defect_id="D-04", blade="3#", position_m=44.0,
                            defect_type="横向裂纹", size_desc="裂纹 3.5cm",
                            level=4, confidence=0.91),
            ],
        )

        rows = "\n".join(
            f"| {d.defect_id} | {d.blade} | {d.position_m:.0f}m | {d.defect_type} "
            f"| {d.size_desc} | {d.level} | {d.confidence:.2f} |"
            for d in report.defects
        )
        high = [d for d in report.defects if d.level >= 3]
        text = (
            f"## 🚁 叶片巡检报告 · {context_id or '全场'}\n\n"
            f"分析无人机图像 **{report.image_count}** 张，识别缺陷 "
            f"**{len(report.defects)}** 处，其中 **{len(high)}** 处需优先处置：\n\n"
            "| 编号 | 叶片 | 位置 | 类型 | 尺寸 | 级别 | 置信度 |\n"
            "| --- | --- | --- | --- | --- | ---: | ---: |\n"
            f"{rows}\n\n"
            "**结论与建议：**\n"
            "1. **级别≥3** 的雷击裂纹 / 横向裂纹需 7 日内停机修复\n"
            "2. 级别 1-2 缺陷纳入下季度计划性维护\n"
            "3. 建议对 2# 叶片加装雷击监测装置\n\n"
            "> 报告可导出 PDF 并自动派发检修工单。"
        )
        meta = {"blade_report": report.model_dump()}
        return text, meta

    # ================================================================== #
    # 5) 自由对话兜底
    # ================================================================== #
    def handle_general(
        self, query: str, context_id: str | None
    ) -> Tuple[str, Dict[str, Any]]:
        """未命中特定意图时的通用回复。

        TODO(real): 直接把 query + 上下文交给 LLM 通用对话链。
        """
        ctx = f"（上下文：{context_id}）" if context_id else "（上下文：全场监控）"
        text = (
            f"针对 SCADA 告警泛滥，系统诊断为**变桨系统异常**。{ctx}\n\n"
            "建议措施：\n"
            "1. 复核桨距角传感器标定\n"
            "2. 检查变桨电机与后备电源\n"
            "3. 若偏差持续，安排无人机巡检并降容运行\n\n"
            f"> 您的问题：{query}"
        )
        return text, {}

    # ================================================================== #
    # Task 2 —— 6 大痛点 handler
    # 每个 handler 均：模拟真实数据源 -> 结构化 Pydantic -> (markdown, metadata)
    # ================================================================== #

    # ---------------- 6) 高空作业与安监管控 ---------------- #
    def handle_safety_control(
        self, query: str, context_id: str | None
    ) -> Tuple[str, Dict[str, Any]]:
        """AI 视频安监：识别高空作业违规行为。

        TODO(real): 接入摄像头/AI 盒子视频流 + 行为识别模型：
            # frames = camera_hub.pull(stream_id)
            # dets = behavior_model.detect(frames)  # 安全带/安全帽/越界
            # 越界判定叠加电子围栏 geofence
        以下为 MOCK。
        """
        violations = [
            SafetyViolation(
                violation_id="SV-001",
                snapshot_url="https://cdn.example.com/safety/sv-001.jpg",
                content="未佩戴安全带",
                person_id="W-1024",
                location=GeoCoordinate(lat=41.2103, lng=113.1102),
                altitude_m=78.0,
                severity="high",
                timestamp="2026-07-26T09:12:30Z",
            ),
            SafetyViolation(
                violation_id="SV-002",
                snapshot_url="https://cdn.example.com/safety/sv-002.jpg",
                content="未佩戴安全帽",
                person_id="W-1031",
                location=GeoCoordinate(lat=41.2110, lng=113.1121),
                altitude_m=12.0,
                severity="medium",
                timestamp="2026-07-26T09:15:04Z",
            ),
        ]
        data = SafetyAlertMetadata(
            context_id=context_id,
            monitored_workers=6,
            violation_count=len(violations),
            violations=violations,
        )
        rows = "\n".join(
            f"| {v.violation_id} | {v.content} | {v.person_id} | {v.altitude_m:.0f}m "
            f"| {v.severity} |"
            for v in violations
        )
        text = (
            f"## 🦺 高空作业安监管控 · {context_id or '全场'}\n\n"
            f"在监作业 **{data.monitored_workers}** 人，识别违规 **{data.violation_count}** 起：\n\n"
            "| 编号 | 识别内容 | 人员 | 高度 | 严重度 |\n"
            "| --- | --- | --- | --- | --- |\n"
            f"{rows}\n\n"
            "> 高危违规已实时推送安全员，截图与坐标见结构化数据。"
        )
        return text, {"safety_control": data.model_dump()}

    # ---------------- 7) 偏航/变桨系统劣化诊断 ---------------- #
    def handle_pitch_yaw_degradation(
        self, query: str, context_id: str | None
    ) -> Tuple[str, Dict[str, Any]]:
        """偏航/变桨劣化：时序偏差 + 劣化系数。

        TODO(real): 从时序库取偏航对风偏差/桨距角反馈，做趋势拟合与劣化建模：
            # series = tsdb.query_yaw_error(turbine, window="7d")
            # index = degradation_model.fit(series)  # 0~1
        以下为 MOCK：给出一段逐步走高的偏差曲线。
        """
        # 横轴时间，纵轴角度偏差（逐步劣化）
        base = [1.2, 1.5, 1.8, 2.6, 3.1, 3.9, 4.8, 5.6]
        series = [
            TimeSeriesPoint(t=f"08:{i * 5:02d}", value=v) for i, v in enumerate(base)
        ]
        data = PitchYawDegradationMetadata(
            context_id=context_id,
            subsystem="yaw",
            metric_unit="deg",
            series=series,
            degradation_index=0.68,
            trend="worsening",
            recommendation="偏航对风偏差持续走高，建议校准风向标并检查偏航齿圈润滑。",
        )
        text = (
            f"## 🧭 偏航/变桨劣化诊断 · {context_id or '全场'}\n\n"
            f"子系统 **{data.subsystem.upper()}**，劣化评估系数 "
            f"**{data.degradation_index:.2f}**（趋势：{data.trend}）。\n\n"
            f"偏差由 {base[0]}° 升至 **{base[-1]}°**，呈单调走高。\n\n"
            f"**建议：** {data.recommendation}\n\n"
            "> 时序图表数据（横轴时间/纵轴角度）见结构化字段 series。"
        )
        return text, {"pitch_yaw_degradation": data.model_dump()}

    # ---------------- 8) 功率预测与弃风优化 ---------------- #
    def handle_power_prediction(
        self, query: str, context_id: str | None
    ) -> Tuple[str, Dict[str, Any]]:
        """未来 24h 功率预测 + 弃风挽回估算。

        TODO(real): 融合数值天气预报(NWP) + 历史功率曲线做时序预测：
            # nwp = weather_api.forecast(farm, hours=24)
            # forecast = power_model.predict(nwp, scada_history)
        以下为 MOCK：构造一条昼夜起伏的预测曲线。
        """
        forecast = []
        recovery = 0.0
        for h in range(24):
            # 简单昼夜风况模型：夜间风大
            factor = 0.55 + 0.35 * (1 if h < 7 or h > 19 else 0.6)
            avail = round(3300 * factor, 1)
            pred = round(avail * 0.92, 1)  # 预测出力
            recovery += avail - pred
            forecast.append(
                PowerForecastPoint(
                    hour=f"{h:02d}:00", predicted_kw=pred, available_kw=avail
                )
            )
        data = PowerPredictionMetadata(
            context_id=context_id,
            horizon_hours=24,
            weather_score=82.5,
            curtailment_recovery_kwh=round(recovery, 1),
            forecast=forecast,
        )
        peak = max(forecast, key=lambda p: p.predicted_kw)
        text = (
            f"## ⚡ 功率预测与弃风优化 · {context_id or '全场'}\n\n"
            f"未来 **24h** 预测完成，气象综合评分 **{data.weather_score}**。\n\n"
            f"- 预测峰值出力：**{peak.predicted_kw:.0f} kW**（{peak.hour}）\n"
            f"- 通过优化调度预计可挽回弃风电量：**{data.curtailment_recovery_kwh:.0f} kWh**\n\n"
            "> 24 点预测功率曲线数组见结构化字段 forecast，可直接绘制折线图。"
        )
        return text, {"power_prediction": data.model_dump()}

    # ---------------- 9) 齿轮箱/主轴承早期预警 ---------------- #
    def handle_gearbox_warning(
        self, query: str, context_id: str | None
    ) -> Tuple[str, Dict[str, Any]]:
        """振动频谱异常频段分析 + 剩余寿命预测。

        TODO(real): 从振动传感器取加速度信号做 FFT/包络解调，匹配故障特征频率：
            # sig = cms.read_vibration(turbine, "gearbox_hss")
            # spectrum = envelope_fft(sig)
            # bands = match_fault_freq(spectrum, bearing_geometry)
        以下为 MOCK。
        """
        bands = [
            SpectrumBand(band_hz="120-160Hz", amplitude=4.8, baseline=1.2,
                         fault_feature="高速轴轴承内圈剥落"),
            SpectrumBand(band_hz="300-360Hz", amplitude=2.1, baseline=0.8,
                         fault_feature="齿轮啮合边频带调制"),
        ]
        data = GearboxWarningMetadata(
            context_id=context_id,
            component="gearbox",
            overall_vibration=6.3,
            abnormal_bands=bands,
            remaining_useful_days=42,
            risk_level="high",
        )
        rows = "\n".join(
            f"| {b.band_hz} | {b.amplitude} | {b.baseline} | {b.fault_feature} |"
            for b in bands
        )
        text = (
            f"## ⚙️ 齿轮箱/主轴承早期预警 · {context_id or '全场'}\n\n"
            f"部件 **{data.component}**，总振动烈度 **{data.overall_vibration} mm/s**，"
            f"风险等级 **{data.risk_level}**。\n\n"
            "**异常频段：**\n\n"
            "| 频段 | 幅值(mm/s) | 基线 | 故障特征 |\n"
            "| --- | ---: | ---: | --- |\n"
            f"{rows}\n\n"
            f"**劣化趋势预测：** 预计剩余可用 **{data.remaining_useful_days}** 天，"
            "建议提前备件并安排检修窗口。\n\n"
            "> 频谱异常频段与趋势见结构化字段 abnormal_bands。"
        )
        return text, {"gearbox_warning": data.model_dump()}

    # ---------------- 10) 多源异构数据孤岛 ---------------- #
    def handle_data_silo(
        self, query: str, context_id: str | None
    ) -> Tuple[str, Dict[str, Any]]:
        """跨系统（ERP/SCADA/气象）数据对齐耗时分析。

        TODO(real): 用统一数据中台/ETL 编排（如 Airflow）采集各源并做时间对齐：
            # for src in sources: latency = etl.align(src, ts_key)
        以下为 MOCK。
        """
        sources = [
            DataSourceAlign(source="SCADA", record_count=86400,
                            align_latency_ms=120.0, status="aligned"),
            DataSourceAlign(source="ERP", record_count=1250,
                            align_latency_ms=340.0, status="delayed"),
            DataSourceAlign(source="Weather", record_count=2880,
                            align_latency_ms=95.0, status="aligned"),
            DataSourceAlign(source="CMS振动", record_count=51200,
                            align_latency_ms=210.0, status="aligned"),
        ]
        total = round(sum(s.align_latency_ms for s in sources), 1)
        data = DataSiloMetadata(
            context_id=context_id,
            total_sources=len(sources),
            total_align_latency_ms=total,
            sources=sources,
        )
        rows = "\n".join(
            f"| {s.source} | {s.record_count} | {s.align_latency_ms:.0f} | {s.status} |"
            for s in sources
        )
        text = (
            f"## 🧩 多源异构数据孤岛治理 · {context_id or '全场'}\n\n"
            f"已接入 **{data.total_sources}** 个数据源，总对齐耗时 "
            f"**{data.total_align_latency_ms:.0f} ms**：\n\n"
            "| 数据源 | 记录数 | 对齐耗时(ms) | 状态 |\n"
            "| --- | ---: | ---: | --- |\n"
            f"{rows}\n\n"
            "> ERP 存在延迟，建议改为增量 CDC 同步以降低对齐耗时。"
        )
        return text, {"data_silo": data.model_dump()}

    # ---------------- 11) 海上天气窗口与交通排程 ---------------- #
    def handle_offshore_logistics(
        self, query: str, context_id: str | None, farm_id: str | None
    ) -> Tuple[str, Dict[str, Any]]:
        """未来 7 天适航窗口 + 推荐船只。仅 offshore 风场可用。

        TODO(real): 融合海洋气象预报（波高/风速/涌浪）+ 船机数据库做适航评估：
            # marine = marine_api.forecast(farm.center, days=7)
            # windows = seakeeping_model.eval(marine, vessel_specs)
        以下为 MOCK。
        """
        # 业务约束：仅近海/海上风场可用
        if not (farm_id and farm_id.startswith("offshore")):
            text = (
                "## 🚢 海上天气窗口与交通排程\n\n"
                "⚠️ 当前为**陆上风场**，海上物流排程不适用。请切换到近海风场"
                "（如 offshore_01）后再试。"
            )
            return text, {"offshore_logistics": None}

        levels = ["green", "yellow", "red", "green", "green", "yellow", "red"]
        waves = [0.8, 1.4, 2.6, 0.9, 1.1, 1.8, 3.0]
        winds = [7.5, 10.2, 15.6, 8.1, 8.8, 12.4, 16.9]
        windows = []
        for i in range(7):
            workable = {"green": 10.0, "yellow": 5.0, "red": 0.0}[levels[i]]
            windows.append(
                WeatherWindowDay(
                    date=f"2026-07-{27 + i:02d}",
                    window=levels[i],
                    wave_height_m=waves[i],
                    wind_speed_ms=winds[i],
                    workable_hours=workable,
                )
            )
        next_ok = next((w.date for w in windows if w.window == "green"), None)
        data = OffshoreLogisticsMetadata(
            context_id=context_id,
            farm_id=farm_id,
            recommended_vessel="CTV 单体交通船（波高≤1.5m）；波高>2m 建议改用 SOV 母船",
            next_workable_date=next_ok,
            windows=windows,
        )
        rows = "\n".join(
            f"| {w.date} | {w.window} | {w.wave_height_m} | {w.wind_speed_ms} "
            f"| {w.workable_hours:.0f}h |"
            for w in windows
        )
        text = (
            f"## 🚢 海上天气窗口与交通排程 · {farm_id}\n\n"
            f"未来 **7 天**适航窗口图谱（🟢适航/🟡受限/🔴禁航）：\n\n"
            "| 日期 | 适航 | 波高(m) | 风速(m/s) | 可作业 |\n"
            "| --- | --- | ---: | ---: | ---: |\n"
            f"{rows}\n\n"
            f"- 最近适航日期：**{data.next_workable_date or '7 天内无绿色窗口'}**\n"
            f"- 推荐船只：{data.recommended_vessel}\n\n"
            "> 红黄绿时间段见结构化字段 windows，可直接渲染甘特图谱。"
        )
        return text, {"offshore_logistics": data.model_dump()}


# 模块级单例
_intent_router = IntentRouter()


def get_intent_router() -> IntentRouter:
    return _intent_router
