# Audio kit: sources and licenses

All 39 sounds in this kit are **original works made by procedural synthesis**. `build_audio.py` generates every sample from
oscillators, filtered noise and algorithmic reverb written in numpy/scipy. The script uses a fixed random seed (20261215).

- No recordings, sample packs, soundfonts or downloaded audio were used. That includes Kenney and other CC0 libraries.
- No melodies, riffs or sounds from the commercial game were referenced or reproduced. The compositions ("Snow Day Lullaby", "Downhill Dash") are new.
- No AI music or audio generation service was used.
- Nothing here carries an attribution, share-alike or non-commercial condition.

| License | Applies to |
|---|---|
| Original work, created for this project. The project owner decides how it is used; no third-party terms apply. | every file in `src/`, `web/`, and `preview_all.mp3` |

## Per-file record

| File (src master; web .ogg + .m4a) | Source | License |
|---|---|---|
| bgm_title_loop | Original synthesis, build_audio.py | Original, no third-party terms |
| bgm_gameplay_loop | Original synthesis, build_audio.py | Original, no third-party terms |
| bgm_gameplay_intensity_stem | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_snow_carve_loop | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_wind_loop | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_steer_swish | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_start_charge | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_start_cancel | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_go_sting | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_full_lock | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_warn_tick | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_tracking_lost | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_slowmo_in | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_tracking_found | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_pause_in | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_pause_out | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_new_best | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_bump | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_bump_big | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_near_miss | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_coin_1 … sfx_coin_4 | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_gem | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_ramp_launch | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_land | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_ui_hover | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_ui_confirm | Original synthesis, build_audio.py | Original, no third-party terms |
| sfx_ui_back | Original synthesis, build_audio.py | Original, no third-party terms |
| preview_all.mp3 | Mix of the files above | Original, no third-party terms |

## Tools used (not redistributed)

| Tool | License | Role |
|---|---|---|
| numpy, scipy | BSD-3-Clause | synthesis and DSP |
| pyloudnorm | MIT | ITU-R BS.1770 loudness measurement |
| ffmpeg (libopus, native AAC encoder, libmp3lame) | ffmpeg build license; LAME is LGPL | encoding only; no encoder code is shipped in the audio files |
| matplotlib (optional) | PSF-based | loop-seam check images |

## Name

The internal working title is a third-party trademark. It is not written into any audio metadata, file name or manifest field.
File metadata says only "Original procedural audio" / "Original synthesis; see LICENSES.md".
| sfx_life_lost | Original synthesis, lives_audio.py via build_audio.py | Original, no third-party terms |
| sfx_last_life | Original synthesis, lives_audio.py via build_audio.py | Original, no third-party terms |
| sfx_heart_pickup | Original synthesis, lives_audio.py via build_audio.py | Original, no third-party terms |
| sfx_game_over | Original synthesis, lives_audio.py via build_audio.py | Original, no third-party terms |
| sfx_play_again | Original synthesis, lives_audio.py via build_audio.py | Original, no third-party terms |
| sfx_land_boost | Original synthesis, lives_audio.py via build_audio.py | Original, no third-party terms |
| sfx_land_boost_clean | Original synthesis, lives_audio.py via build_audio.py | Original, no third-party terms |
| sfx_speed_pad | Original synthesis, lives_audio.py via build_audio.py | Original, no third-party terms |
| sfx_accel_whoosh | Original synthesis, speedfeel_audio.py via build_audio.py | Original, no third-party terms |
