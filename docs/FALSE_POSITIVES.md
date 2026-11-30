# Known causes of false alerts

The out-of-frame and possible-phone-use checks flag moments for a person to look at. They do not know why someone looked away or left the picture. Every item below can raise an alert for an ordinary reason. Read an incident as "worth a look", never as a finding.

Nothing here has been measured on real people yet. The list comes from how the checks work.

## Out of frame

| Cause | What happens | What to do |
|---|---|---|
| The candidate leans out of the picture, reaches for a drink or a document, or turns away briefly | No face for more than the absence threshold | Check the time and duration. A few seconds is normal. |
| The camera is mounted low, high or off to one side | The face sits near an edge, so it can count as mostly outside the frame | Ask the candidate to centre themselves before the start. Raise `edgeMargin` tolerance if needed. |
| Poor lighting, a backlit window, or a very dim room | The face is not detected, or only on and off | Improve the light. The video-quality notice may already say so. |
| Glasses glare, a mask, a hand over the mouth, or a hat | Face detection can drop out | Ask the candidate to adjust. |
| A short connection or camera stall | Frames stop, so the face seems to vanish | Look at the frame rate and any "camera issue" incident near the same time. |
| The candidate has stepped away with permission (a break) | Looks like absence | Pause the session. The check is suspended while paused. |

## Possible phone use

| Cause | What happens | What to do |
|---|---|---|
| **Notes the candidate is allowed to use** (paper, a notebook, a second device for notes) | Looking down or aside repeatedly at one spot, with a reading rhythm | Use "This interview allows notes". It switches this check off. |
| **A second monitor** beside or above the laptop (shared documents, a code editor, the interview itself in another window) | Gaze goes to one off-screen spot again and again | Ask where the candidate's windows are before the start. |
| The camera is mounted below or beside the screen, or the laptop is angled | Normal looking at the screen reads as down or sideways | Calibration scales to the candidate's own gaze, but an extreme setup can still look "off". Re-seat the camera and recalibrate. |
| **Neurodivergent or atypical eye movement**, such as avoiding eye contact, looking away to think or listen, or frequent glances at a fixed place | Repeated glances to the same spot | Treat as a normal pattern for that person. Use "Reviewed, no concern". |
| Looking down to think, to recall, or at the keyboard while typing | Downward gaze and head pitch | Typing is a normal reason. The check needs several signals together, and it needs the pattern to repeat. It can still happen. |
| Glasses glare, reflections, or a screen glare on the eyes | The tracker's eye position can jump | Improve the light, and check the face close-up in the report. |
| A small or low-resolution camera, or a far-away face | The eye position estimate is noisy | Move closer, use a better camera. |
| A phone lying in view for another reason (a timer, a charger, a second factor code) | The phone-shaped object check can see it | The object signal alone never raises an alert. Read the other signals before judging. |
| The head tilted down for a cough, a sneeze or a stretch | Head pose signal | One short episode cannot raise an incident. |

## Limits of the object check

A small phone is often not visible at webcam size, is often out of frame (below the camera or flat on a desk), and is often missed by the detector. A quiet object check does not mean there was no phone. A detection does not mean the phone was used. Because of this the object check carries a low weight, is off unless it is ticked, and never raises an alert alone.

## What the tool will never do

It will not end an interview, mark a candidate as failed, or say that anyone cheated. A person reviews each incident and can mark it "Reviewed, no concern".

## If you tell candidates

Say what is checked, that the checks run on your computer, that nothing is uploaded, and what is saved (incident records, and a small picture only if you chose that). Tell them the checks can be wrong, and that a person looks at any flag before anything else happens.
