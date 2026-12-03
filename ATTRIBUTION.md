# Third-party material

This simulator redistributes material from Pollen Robotics and Rhoban. All of it keeps its original license.

| Material | Path | Source | License |
|---|---|---|---|
| STL meshes (decimated to ~2400 faces each, i.e. **modified**) | `public/assets/microduck/meshes/` | [pollen-robotics/microduck](https://github.com/pollen-robotics/microduck) / [microduck_rl](https://github.com/pollen-robotics/microduck_rl) | **CC BY-NC-SA 4.0** © Pollen Robotics — non-commercial use only, share-alike |
| MJCF robot models (actuators converted to torque motors for the BAM model, damping/frictionloss zeroed) | `public/assets/microduck/*.xml` | pollen-robotics/microduck_rl | Apache-2.0 |
| ONNX policies + `manifest.json` | `public/policies/` | [huggingface.co/pollen-robotics/microduck-policies](https://huggingface.co/pollen-robotics/microduck-policies) | Apache-2.0 |
| Emotion keyframes + sounds | `public/emotions/` | pollen-robotics/microduck (`robotd/emotions`) | Apache-2.0 |
| BAM actuator model (M6) and XL330 parameters, ported to JS | `src/sim/bam.js`, `src/sim/constants.js` | [Rhoban/bam](https://github.com/Rhoban/bam), branch `xl330m288t-mg-rl` | see upstream repository |
| robotd control logic, observation layout, look-at IK, packet formats (re-implemented in JS) | `src/control/`, `src/sim/kinematics.js`, `src/sim/electrical.js` | pollen-robotics/microduck | Apache-2.0 |

Because the meshes are CC BY-NC-SA 4.0, **any distribution of this simulator including them must be non-commercial and carry the same license for those files.**

Runtime libraries: MuJoCo (`@mujoco/mujoco`, Apache-2.0), three.js (MIT), ONNX Runtime Web (MIT), Vite (MIT).

This project is not affiliated with or endorsed by Pollen Robotics.
