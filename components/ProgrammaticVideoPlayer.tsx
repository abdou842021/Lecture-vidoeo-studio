"use client";

import { Player } from "@remotion/player";
import { useMemo } from "react";
import { EducationalVideo } from "@/video-engine/remotion/EducationalVideo";
import { starterScenes, type VideoScene } from "@/video-engine/remotion/types";

type Props = {
  title?: string;
  scenes?: VideoScene[];
};

export default function ProgrammaticVideoPlayer({
  title = "Lecture Studio",
  scenes = starterScenes
}: Props) {
  const durationInFrames = useMemo(
    () => Math.max(1, scenes.reduce((total, scene) => total + Math.max(1, scene.durationInFrames), 0)),
    [scenes]
  );

  return (
    <div style={{ width: "100%", aspectRatio: "16 / 9", overflow: "hidden", borderRadius: 12, background: "#0b1730" }}>
      <Player
        component={EducationalVideo}
        inputProps={{ title, scenes }}
        durationInFrames={durationInFrames}
        fps={30}
        compositionWidth={1920}
        compositionHeight={1080}
        controls
        style={{ width: "100%", height: "100%" }}
      />
    </div>
  );
}
