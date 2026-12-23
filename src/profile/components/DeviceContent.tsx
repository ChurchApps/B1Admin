import React, { useEffect } from "react";
import { Checkbox, FormControlLabel, FormGroup } from "@mui/material";
import { ApiHelper, ArrayHelper, Locale } from "@churchapps/apphelper";
import { type DeviceInterface } from "../DevicesPage";

interface Props {
  device: DeviceInterface;
}

interface DeviceContentInterface {
  deviceId: string;
  contentId: string;
  contentType: string;
}

// A Lessons.church classroom as /classrooms returns it.
interface ClassroomInterface {
  id?: string;
  name?: string;
}

export const DeviceContent = (props: Props) => {
  const [classRooms, setClassRooms] = React.useState<ClassroomInterface[]>([]);
  const [contents, setContents] = React.useState<DeviceContentInterface[]>([]);

  const loadData = () => {
    ApiHelper.get("/classrooms", "LessonsApi").then((data: ClassroomInterface[]) => {
      setClassRooms(data);
    }).catch(() => { /* Lessons.church is optional here; the screen still works without its classrooms */ });
    ApiHelper.get("/deviceContents/deviceId/" + props.device.id, "MessagingApi").then((data: DeviceContentInterface[]) => {
      setContents(data);
    });
  };

  useEffect(loadData, [props.device.id]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      const newRecord: DeviceContentInterface = { deviceId: props.device.id, contentType: "classroom", contentId: e.target.value };
      ApiHelper.post("/deviceContents", [newRecord], "MessagingApi").then(() => {
        loadData();
      });
    } else {
      const existing = ArrayHelper.getOne(contents, "contentId", e.target.value);
      if (!existing?.id) return;
      ApiHelper.delete("/deviceContents/" + existing.id, "MessagingApi").then(() => {
        loadData();
      });
    }
  };

  return (
    <>
      <hr />
      <h3>{Locale.label("profile.deviceContent.associatedContent")}</h3>
      <FormGroup>
        {classRooms.map((c) => (
          <FormControlLabel
            key={c.id}
            control={
              <Checkbox
                value={c.id}
                onChange={handleChange}
                checked={!!ArrayHelper.getOne(contents, "contentId", c.id)}
                data-testid={`classroom-checkbox-${c.id}`}
                slotProps={{ input: { "aria-label": Locale.label("profile.deviceContent.classroomAria").replace("{name}", c.name || "") } }}
              />
            }
            label={c.name}
          />
        ))}
      </FormGroup>
    </>
  );
};
