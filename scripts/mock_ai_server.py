#!/usr/bin/env python3
"""Local OpenAI/DeepSeek-compatible mock server for EIDOLON live-AI verification.

Not part of the production site. Run: python scripts/mock_ai_server.py [port]
If scripts/mock_ai_fail.flag exists, returns HTTP 503 (used to test fallback).
"""
import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FAIL_FLAG = ROOT / "mock_ai_fail.flag"
LOG = ROOT / "mock_ai_calls.log"

QUESTIONS = [
    "在一个临时起意的周末聚会上，我很快就能和刚认识的人聊得热络起来。",
    "面对一个全新的问题，我更喜欢先弄懂它背后的原理，而不是立刻照着步骤去做。",
    "当团队意见僵持不下时，我更愿意先把事实与逻辑摊开，而不是急着照顾气氛。",
    "出发旅行前，我通常会把行程与备选方案安排得七七八八才安心。",
    "任务进行到一半时突然被打乱，我仍能比较快地调整状态继续前进。",
    "如果周五晚上突然空出来，我更想一个人窝在家里，把喜欢的剧一次看完。",
    "走进一个陌生的环境时，我会先观察大家怎么互动，再决定自己要怎么加入。",
    "我更享受把一个模糊的念头慢慢推演成一套可以落地的方案。",
    "朋友向我倾诉烦恼时，我第一反应常常是帮他把问题拆开，看看能怎么解决。",
    "我喜欢把待办事项按优先级排好，再一项一项地划掉。",
    "在一群人里，我常常是那个主动开启话题、让气氛热起来的人。",
    "读到一本好书时，我忍不住会想：它还能和哪些看似无关的领域连在一起？",
    "做重要选择时，我会先问自己：这个决定符合我真正看重的东西吗？",
    "计划有变时，我通常能很快找到替代方案，甚至觉得这样更有趣。",
]

CHAPTERS = [
    ("可能性风暴", "你的内在像一片永远在生长的星云：一个念头会牵出十条新路，一个常识也值得被翻过来看看背面。你并不是为了反对而反对，而是天生难以忍受“事情只能如此”。这份自由让你保有孩子般的好奇，也让你总能在别人停下的地方多看见一种可能。"),
    ("火花与碰撞", "你的天赋在人群中最容易发光。你擅长把两个毫不相干的领域接在一起，用一个刁钻的问题撬开僵局，再以轻巧的幽默把紧张化解。别人沿着地图走，你边走边画地图；越是没有先例的领域，你越能跑得漂亮。好的团队会把你放在需要破题的位置。"),
    ("逃逸的艺术", "阴影往往不是恶意，而是惯性：当对话太严肃，你用玩笑溜走；当任务进入重复阶段，你的注意力已经飞向下一片新大陆。你讨厌被定义，却可能因此迟迟不让承诺落地。你需要的不是把自己塞进格子，而是学会在关键处留下来，把一件事做到底。"),
    ("把星火收成一束", "试着在开口前先说清楚意图：“我在头脑风暴，不是否定你。”给灵感装上一个轻量的记录工具，让它们在二十四小时内落到纸上。再挑一件真正在意的事，设定一个不超过九十天的期限，把“有趣就好”推进到“做完再说”。"),
]

SYSTEM_INSIGHTS = {
    "bigFive": "你的开放性像一扇大开的窗，尽责性则更像随天气开合的门。这让你在探索阶段拥有罕见的速度，在需要长期守成时，需要用外部结构替自己保留一点耐心。",
    "disc": "D 与 I 的组合让你既能点火也能推进，但要留意快节奏中的表达力度。给团队留出回应的时间，会让人更愿意跟随你的方向，而不是只听见你的声音。",
    "enneagram": "七号与五号在你身上拉扯：一边想拥抱所有可能，一边又想退回自己的思想实验室。允许二者轮流上场，而不是互相否定，你会更有定力。",
    "holland": "研究型与艺术型的组合指向需要同时用到“想明白”和“表达出来”的领域。你在既有严谨度又有创作自由的环境里，最容易进入心流。",
    "attachment": "你渴望亲密，也需要可呼吸的空间。把“我需要一点独处，但我仍然在乎你”说出口，会让你的关系少很多不必要的猜测。",
}


def cjk_len(s):
    return len(s)


def build_question_response():
    idx = int(time.time() * 1000) % len(QUESTIONS)
    q = QUESTIONS[idx]
    return {
        "text": q,
    }


def build_report_response(user_prompt):
    is_ai_mode = "systemInsights" in user_prompt and "bigFive" in user_prompt
    payload = {
        "headline": "在六重镜像里，你是自己的星图",
        "summary": "你是一个把思考当作游乐场的人：既能迅速捕捉别人忽略的可能性，也享受用逻辑把它拆开、重装。你的光来自好奇与机敏，而你的课题，是在纷繁的选项里为真正重要的事停留。",
        "portrait": "如果把此刻的你画成一张星图，最亮的那颗星一定在“可能性”的方向。你习惯从一句普通的话里听出弦外之音，也喜欢把两个看似无关的点连成一条新路。人群中的你灵活、幽默，能用一句玩笑化解僵局；独处时，你的大脑仍在高速运转，把白天的碎片拼成新的模型。你并非不重视承诺，只是重复与封闭会让你感到缺氧。真正适合你的节奏，是给自己留出探索的旷野，同时为在意的人和事修一条能走回去的路。",
        "chapters": [{"icon": "🌌", "title": t, "content": c} for t, c in CHAPTERS],
    }
    if is_ai_mode:
        payload["systemInsights"] = SYSTEM_INSIGHTS
    return payload


class Handler(BaseHTTPRequestHandler):
    server_version = "EIDOLONMockAI/1.0"

    def log_message(self, fmt, *args):
        # quieter console; write to log file below
        pass

    def _send(self, status, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if not self.path.rstrip("/").endswith("chat/completions"):
            self._send(404, {"error": {"message": "not found"}})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length).decode("utf-8")
            req = json.loads(raw)
        except Exception as exc:
            self._send(400, {"error": {"message": f"bad request: {exc}"}})
            return

        system = ""
        user = ""
        for m in req.get("messages", []):
            if m.get("role") == "system":
                system += m.get("content", "")
            elif m.get("role") == "user":
                user += m.get("content", "")
        model = req.get("model", "mock-eidolon")
        kind = "report" if "首席人格解读师" in system else ("followup" if "边界追问设计师" in system else "question")
        fail = FAIL_FLAG.exists()
        thinking = req.get("thinking")
        thinking_type = thinking.get("type") if isinstance(thinking, dict) else None
        reasoning_effort = req.get("reasoning_effort")
        try:
            with LOG.open("a", encoding="utf-8") as f:
                f.write(json.dumps({"ts": time.time(), "kind": kind, "fail": fail, "model": model, "systemLen": len(system), "userLen": len(user), "maxTokens": req.get("max_tokens"), "thinking": thinking_type, "reasoningEffort": reasoning_effort, "responseFormat": (req.get("response_format") or {}).get("type") if isinstance(req.get("response_format"), dict) else None}, ensure_ascii=False) + "\n")
        except Exception:
            pass
        if fail:
            self._send(503, {"error": {"message": "mock upstream failure requested by flag file"}})
            return

        # Optional: emulate a slow final report call (seconds). Used by
        # scripts/test_ai_report_timeout.py to prove the extended report timeout.
        try:
            report_delay = float(os.environ.get("MOCK_AI_REPORT_DELAY", "0") or "0")
        except ValueError:
            report_delay = 0.0
        if kind == "report" and report_delay > 0:
            time.sleep(report_delay)

        # Optional: reproduce the "reasoning ate the whole completion budget" failure.
        # While thinking is enabled the mock returns finish_reason=length + empty content;
        # an automatic non-thinking retry then receives the normal report JSON.
        truncate_thinking_report = os.environ.get("MOCK_AI_REPORT_TRUNCATE_THINKING", "") == "1"
        if kind == "report" and truncate_thinking_report and thinking_type != "disabled":
            max_t = int(req.get("max_tokens") or 3000)
            self._send(200, {
                "id": "chatcmpl-mock-" + str(int(time.time() * 1000)),
                "object": "chat.completion",
                "created": int(time.time()),
                "model": model,
                "choices": [{"index": 0, "message": {"role": "assistant", "content": ""}, "finish_reason": "length"}],
                "usage": {"prompt_tokens": 1680, "completion_tokens": max_t, "total_tokens": 1680 + max_t},
            })
            return

        if kind == "report":
            content = json.dumps(build_report_response(user), ensure_ascii=False)
            prompt_tokens, completion_tokens = 1680, 1280
        else:
            content = json.dumps(build_question_response(), ensure_ascii=False)
            prompt_tokens, completion_tokens = 412, 46
        self._send(200, {
            "id": "chatcmpl-mock-" + str(int(time.time() * 1000)),
            "object": "chat.completion",
            "created": int(time.time()),
            "model": model,
            "choices": [{"index": 0, "message": {"role": "assistant", "content": content}, "finish_reason": "stop"}],
            "usage": {"prompt_tokens": prompt_tokens, "completion_tokens": completion_tokens, "total_tokens": prompt_tokens + completion_tokens},
        })


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5099
    print(f"Mock EIDOLON AI server listening on http://127.0.0.1:{port}/v1/chat/completions")
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
