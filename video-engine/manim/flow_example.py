from manim import *

class LearningProcess(Scene):
    def construct(self):
        title = Text("How an idea becomes understanding", font_size=38, weight=BOLD)
        title.to_edge(UP)
        self.play(Write(title))

        labels = ["Question", "Explanation", "Understanding"]
        colors = [BLUE_C, TEAL_C, GREEN_C]
        nodes = VGroup(*[
            RoundedRectangle(width=3.1, height=1.15, corner_radius=0.18, color=color)
            for color in colors
        ]).arrange(RIGHT, buff=0.55)

        texts = VGroup(*[
            Text(label, font_size=25, color=WHITE).move_to(node)
            for label, node in zip(labels, nodes)
        ])
        arrows = VGroup(*[
            Arrow(nodes[i].get_right(), nodes[i + 1].get_left(), buff=0.12, color=YELLOW)
            for i in range(2)
        ])

        self.play(LaggedStart(*[Create(node) for node in nodes], lag_ratio=0.2))
        self.play(LaggedStart(*[FadeIn(text, shift=UP * 0.15) for text in texts], lag_ratio=0.2))
        self.play(LaggedStart(*[GrowArrow(arrow) for arrow in arrows], lag_ratio=0.25))
        self.wait(1.5)
