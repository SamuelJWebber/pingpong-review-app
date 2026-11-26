# Footage source candidates and license findings (verified 2026-11-25)

Read-only source research. No downloads, uploads, signups, spend, or outreach were performed.
License texts were read on the source pages cited below. "Verified" means the license is stated
on the source page; it does not mean the license fits our use.

**Use context:** the project's stated purpose is a commercial coaching product. All verified
explicit-license sources below are Creative Commons NonCommercial. Internal R&D for a commercial
product may still be commercial use; we do not treat NC licenses as unblocking development, and
we do not relabel the purpose as research. A copyright license also does not by itself settle
sending identifiable video of people to an external AI provider. Downloads/uploads/tests are on
hold pending a fitting license/consent path. No vendor outreach is approved.

## Candidates

| Source | URL | License (as stated on source) | Full-point suitability | Notes |
| --- | --- | --- | --- | --- |
| OpenTTGames (OSAI) | https://lab.osai.ai/ | CC BY-NC-SA 4.0 | YES - 5 full matches (10-25 min) + 7 test videos, full HD 120 fps, fixed side-of-table camera, both players visible, continuous rallies; event/ball/mask annotations | Canonical license page. NC + ShareAlike; player consent not documented |
| Extended OpenTTGames | https://arxiv.org/abs/2512.19327 | CC BY-NC-SA 4.0 (same as source dataset, stated in paper) | Same videos; adds frame-accurate stroke types, posture labels, rally/point outcome tags | Paper explicitly positions itself as the transparent-license option |
| T3Set (Zhejiang Univ, KDD'25) | https://zenodo.org/records/15516144 | CC BY-NC-SA 4.0 | NO - isolated technique drills, no rallies. Value: real coach comments timestamped to video (coaching-output ground truth) | 32 anonymized amateurs, 2 camera angles, pose + sensor + coach text. Code: https://github.com/jima-cs/t3set |
| LATTE-MV / Open University multi-view | https://ordo.open.ac.uk/articles/dataset/Multi-view_table_tennis_video_sequence_for_ball_detection_purposes/25118078 | CC BY-NC 4.0; page states "non-commercial research purposes only" | Partial - 3 local-league match sequences, ball-tracking oriented | Up to 4 cameras, ball-location ground truth for some sequences |

## Rejected as unverified routes

| Source | Why rejected |
| --- | --- |
| TTHQ (https://github.com/KieDani/UpliftingTableTennis) | Repo is GPL-3.0 code only; the videos are third-party downloads listed in video_list.txt with no footage license |
| TTStroke-21 | Restrictive license, per the Extended OpenTTGames paper |
| Kinetics / UCF101 table-tennis classes | Underlying YouTube rights; no analysis license on clips |
| Kaggle mirror of OpenTTGames | Mirror only; canonical license is lab.osai.ai |

## Precise gap

Every explicit-license table-tennis video source verified is NonCommercial, and none documents
player consent for analysis (copyright-level licenses only). Remaining paths:
(a) footage the user records himself with all participants' consent - a potential path, not
automatically all-rights (consent scope and provider terms still to settle);
(b) dataset-owner permission for commercial use (vendor outreach, not approved);
(c) a commercially-licensed source - none found among table-tennis datasets.

Decision on the path forward belongs to the user via Main.
