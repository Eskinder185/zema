"""Reference-pipeline benchmark (synthetic). Writes docs/benchmarks/reference-benchmark.{json,md}.

Synthetic signals characterise the offline analysis under controlled conditions.
They are NOT a measure of real-world singing or recording accuracy.
"""

import json
import math
import platform
import time
from datetime import UTC, datetime
from pathlib import Path

import numpy as np

from zema_audio import pipeline
from zema_audio.synthetic import melody, sine

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / "docs" / "benchmarks"


def _resample_to_analysis(y: np.ndarray, sr: int) -> np.ndarray:
    import librosa

    return librosa.resample(y, orig_sr=sr, target_sr=pipeline.ANALYSIS_SR).astype(np.float32)


def _errors(hz: list[float | None], truth: float) -> list[float]:
    return [abs(1200 * math.log2(h / truth)) for h in hz if h]


def run() -> dict[str, object]:
    rows: list[dict[str, object]] = []
    for sr in (22050, 44100, 48000):
        for f in (82.41, 130.81, 196.0, 261.63, 392.0, 587.33, 880.0):
            for label, sig in (
                ("pure tone", sine(f, sr, 2.0, 0.4)),
                ("harmonic tone", melody([(0.0, 2.0, f)], sr, tail_s=0.0)),
                ("vibrato ±40c", melody([(0.0, 2.0, f)], sr, vibrato_cents=40, tail_s=0.0)),
            ):
                y = _resample_to_analysis(sig, sr)
                c = pipeline.extract_contour(y)
                errs = _errors(c.hz[10:-10], f)
                rows.append(
                    {
                        "category": label,
                        "sample_rate": sr,
                        "f0": f,
                        "median_cents": float(np.median(errs)) if errs else None,
                        "voiced_ratio": c.voiced_ratio,
                        "octave_errors": sum(1 for e in errs if abs(e - 1200) < 100),
                    }
                )
        rng = np.random.default_rng(sr)
        for snr in (20, 10, 0):
            tone = melody([(0.0, 2.0, 220.0)], sr, tail_s=0.0)
            rms = float(np.sqrt(np.mean(tone**2)))
            noisy = tone + rng.standard_normal(tone.size).astype(np.float32) * rms / 10 ** (snr / 20)
            c = pipeline.extract_contour(_resample_to_analysis(noisy, sr))
            errs = _errors(c.hz[10:-10], 220.0)
            rows.append(
                {
                    "category": f"noise SNR {snr} dB",
                    "sample_rate": sr,
                    "f0": 220.0,
                    "median_cents": float(np.median(errs)) if errs else None,
                    "voiced_ratio": c.voiced_ratio,
                    "octave_errors": sum(1 for e in errs if abs(e - 1200) < 100),
                }
            )
        silence = pipeline.extract_contour(np.zeros(pipeline.ANALYSIS_SR * 2, dtype=np.float32))
        rows.append(
            {
                "category": "silence",
                "sample_rate": sr,
                "f0": None,
                "median_cents": None,
                "voiced_ratio": silence.voiced_ratio,
                "octave_errors": 0,
            }
        )

    # Throughput: full analysis of a 60 s melody.
    notes: list[tuple[float, float, float | None]] = [
        (i * 0.5, 0.45, 196.0 * 2 ** ((i % 8) / 12)) for i in range(120)
    ]
    y = _resample_to_analysis(melody(notes, 22050), 22050)
    t0 = time.perf_counter()
    result = pipeline.analyze(y)
    elapsed = time.perf_counter() - t0

    summary: dict[str, dict[str, object]] = {}
    for cat in sorted({str(r["category"]) for r in rows}):
        rs = [r for r in rows if r["category"] == cat]
        meds = [float(r["median_cents"]) for r in rs if r["median_cents"] is not None]  # type: ignore[arg-type]
        summary[cat] = {
            "cases": len(rs),
            "median_of_median_cents": round(float(np.median(meds)), 2) if meds else None,
            "worst_median_cents": round(max(meds), 2) if meds else None,
            "mean_voiced_ratio": round(float(np.mean([float(r["voiced_ratio"]) for r in rs])), 3),  # type: ignore[arg-type]
            "octave_errors": int(sum(int(r["octave_errors"]) for r in rs)),  # type: ignore[call-overload]
        }
    return {
        "generated_at": datetime.now(UTC).isoformat(),
        "algorithm": "zema.pyin@1.0.0 via zema.reference-pipeline@" + pipeline.PIPELINE_VERSION,
        "conditions": {
            "python": platform.python_version(),
            "machine": f"{platform.system()} {platform.release()} {platform.machine()}",
            "processor": platform.processor(),
            "analysis_sr": pipeline.ANALYSIS_SR,
            "hop": pipeline.HOP,
            "note": "Synthetic signals. Not a measure of real-world singing accuracy.",
        },
        "summary": summary,
        "throughput": {
            "audio_seconds": round(len(y) / pipeline.ANALYSIS_SR, 1),
            "analysis_seconds": round(elapsed, 2),
            "realtime_factor": round((len(y) / pipeline.ANALYSIS_SR) / elapsed, 1),
            "phrases": result.report["phrases"],
            "reliable": result.reliable,
        },
        "cases": rows,
    }


def main() -> None:
    report = run()
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "reference-benchmark.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    lines = [
        "# Reference pipeline benchmark (synthetic)",
        "",
        f"Generated {report['generated_at']} by `pnpm bench:audio` · {report['algorithm']}",
        "",
        f"Conditions: {report['conditions']}",
        "",
        "> Synthetic signals. Not a measure of real-world singing accuracy.",
        "",
        "| Category | Cases | Median of median error (cents) | Worst case median | Mean voiced ratio "
        "| Octave errors |",
        "|---|---|---|---|---|---|",
    ]
    summary = report["summary"]
    assert isinstance(summary, dict)
    for cat, s in summary.items():
        cells = [
            cat,
            s["cases"],
            s["median_of_median_cents"],
            s["worst_median_cents"],
            s["mean_voiced_ratio"],
            s["octave_errors"],
        ]
        lines.append("| " + " | ".join(str(c) for c in cells) + " |")
    t = report["throughput"]
    assert isinstance(t, dict)
    lines += [
        "",
        f"Throughput: {t['audio_seconds']} s of audio analysed in {t['analysis_seconds']} s "
        f"({t['realtime_factor']}x real time) on the machine above.",
    ]
    (OUT / "reference-benchmark.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(json.dumps(report["summary"], indent=1))
    print(json.dumps(report["throughput"]))


if __name__ == "__main__":
    main()
