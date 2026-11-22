alter table home_scenes drop constraint home_scenes_scene_check;
alter table home_scenes add constraint home_scenes_scene_check check (scene in ('intro', 'debut', 'audience'));
