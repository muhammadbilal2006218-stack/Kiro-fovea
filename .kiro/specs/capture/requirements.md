# Capture: Requirements

Input sources, frame loop and FPS governor.

## Acceptance criteria (EARS)

1. WHEN the user selects Local Webcam, THE system SHALL request a video stream with `getUserMedia` and show live video. THE system SHALL always call `getUserMedia` with `audio: false`: the webcam stream never carries audio. WHEN the user has ticked the speech-analysis checkbox, the browser's `SpeechRecognition` makes its own microphone request, and Fovea SHALL NOT open a second microphone capture. THE system SHALL NOT request the microphone at all when the checkbox is unticked.
2. WHEN the user selects Zoom/Teams capture, THE system SHALL call `getDisplayMedia` for a window or tab. THE system SHALL request the shared audio (`audio: true`) only when the user has ticked speech analysis, and SHALL otherwise request video only (`audio: false`), because Fovea never analyzes or records shared audio.
3. IF speech analysis is on AND the captured stream has no audio track, THEN THE system SHALL continue with video only and display "NO TAB AUDIO: share a browser tab to include audio". WHILE speech analysis is off, THE system SHALL NOT show that note, because no audio was requested.
4. IF permission is denied, THEN THE system SHALL show an in-theme error naming the cause and a retry action.
5. WHEN a stream track ends, THE system SHALL stop analysis, show "SIGNAL LOST", and offer to reselect a source.
6. WHEN the user chooses a different camera, THE system SHALL switch devices without reloading the page.
7. WHILE analysis runs, THE system SHALL process frames on a requestAnimationFrame loop using a detached canvas (one that is never attached to the page), targeting 30 FPS. All analysis currently runs on the main thread.
8. IF mean frame processing time exceeds 33 ms over 30 frames, THEN THE system SHALL degrade to 15 FPS; WHEN it stays under 20 ms for 90 frames, THE system SHALL restore 30 FPS.
9. THE system SHALL display FPS and per-frame latency continuously.
10. WHILE in capture mode, THE system SHALL track the largest detected face by default.
11. WHEN the user clicks a face, THE system SHALL lock tracking to that face until unlocked or lost for 3 seconds.
12. WHEN the browser lacks required APIs (not Chrome/Edge desktop), THE system SHALL show a compatibility notice.
13. WHEN analysis stops (end of session, wipe, lost signal or a new source starting), THE system SHALL stop all tracks and release the stream. WHEN analysis is only paused, THE system SHALL keep the stream so it can resume without recalibrating.
14. WHEN the user presses "Check camera" on the Setup screen, THE system SHALL request camera access, release the camera immediately, and list the camera names that become available.
15. WHERE the browser supports the Permissions API, THE Setup screen SHALL show the camera permission state (and the microphone state when speech analysis is ticked). Otherwise it SHALL show "unknown".
16. WHILE in capture mode, THE system SHALL let the user lock tracking to a face, and release the lock, from the keyboard as well as by clicking the video.
