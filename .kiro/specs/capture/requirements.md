# Capture: Requirements

Input sources, frame loop and FPS governor.

## Acceptance criteria (EARS)

1. WHEN the user selects Local Webcam, THE system SHALL request a stream with `getUserMedia({video, audio})` and show live video.
2. WHEN the user selects Zoom/Teams capture, THE system SHALL call `getDisplayMedia({video, audio: true})` for a window or tab.
3. IF the captured stream has no audio track, THEN THE system SHALL continue with video only and display "NO TAB AUDIO: share a browser tab to include audio".
4. IF permission is denied, THEN THE system SHALL show an in-theme error naming the cause and a retry action.
5. WHEN a stream track ends, THE system SHALL stop analysis, show "SIGNAL LOST", and offer to reselect a source.
6. WHEN the user chooses a different camera, THE system SHALL switch devices without reloading the page.
7. WHILE analysis runs, THE system SHALL process frames on a requestAnimationFrame loop using an offscreen canvas, targeting 30 FPS.
8. IF mean frame processing time exceeds 33 ms over 30 frames, THEN THE system SHALL degrade to 15 FPS; WHEN it stays under 20 ms for 90 frames, THE system SHALL restore 30 FPS.
9. THE system SHALL display FPS and per-frame latency continuously.
10. WHILE in capture mode, THE system SHALL track the largest detected face by default.
11. WHEN the user clicks a face, THE system SHALL lock tracking to that face until unlocked or lost for 3 seconds.
12. WHEN the browser lacks required APIs (not Chrome/Edge desktop), THE system SHALL show a compatibility notice.
13. WHEN analysis stops, THE system SHALL stop all tracks and release the stream.
