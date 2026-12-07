# Manim scientific animation engine

Install the Python requirements from the repository root or copy this folder into the rendering worker image:

```bash
python -m pip install -r video-engine/manim/requirements.txt
manim -pql video-engine/manim/flow_example.py LearningProcess
```

The sample creates a simple educational process diagram entirely with vector objects. For production, render at the chosen quality profile and pass the resulting video asset into the Remotion composition.

Manim is optional. The primary application should remain useful without a Python runtime; use it for mathematical, geometric, and scientific scenes where it adds clear value.
