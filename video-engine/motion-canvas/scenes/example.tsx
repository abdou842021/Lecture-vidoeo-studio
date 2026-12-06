import { makeScene2D } from "@motion-canvas/2d";
import { all, createRef, waitFor } from "@motion-canvas/core";
import { Line, Rect, Txt } from "@motion-canvas/2d";

export default makeScene2D(function* (view) {
  const heading = createRef<Txt>();
  const question = createRef<Rect>();
  const explanation = createRef<Rect>();
  const result = createRef<Rect>();
  const connectorA = createRef<Line>();
  const connectorB = createRef<Line>();

  view.add(
    <>
      <Txt ref={heading} text="From question to understanding" y={-250} fontSize={54} fill="#f4f7ff" />
      <Rect ref={question} x={-480} y={20} width={280} height={130} radius={24} fill="#1e3a5f" stroke="#78a9ff" lineWidth={4}>
        <Txt text="Question" fontSize={34} fill="#ffffff" />
      </Rect>
      <Rect ref={explanation} x={0} y={20} width={280} height={130} radius={24} fill="#174d50" stroke="#5ad1b3" lineWidth={4}>
        <Txt text="Explanation" fontSize={34} fill="#ffffff" />
      </Rect>
      <Rect ref={result} x={480} y={20} width={280} height={130} radius={24} fill="#4b3a20" stroke="#f2bd68" lineWidth={4}>
        <Txt text="Understanding" fontSize={30} fill="#ffffff" />
      </Rect>
      <Line ref={connectorA} points={[[-330, 20], [-150, 20]]} stroke="#f2bd68" lineWidth={6} endArrow />
      <Line ref={connectorB} points={[[150, 20], [330, 20]]} stroke="#f2bd68" lineWidth={6} endArrow />
    </>
  );

  heading().opacity(0);
  question().opacity(0);
  explanation().opacity(0);
  result().opacity(0);
  connectorA().end(0);
  connectorB().end(0);

  yield* all(
    heading().opacity(1, 0.6),
    question().opacity(1, 0.6),
    explanation().opacity(1, 0.6),
    result().opacity(1, 0.6)
  );
  yield* all(connectorA().end(1, 0.8), connectorB().end(1, 0.8));
  yield* waitFor(1);
});
