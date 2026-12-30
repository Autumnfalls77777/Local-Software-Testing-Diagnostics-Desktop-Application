CREATE TABLE issues(
 id INTEGER PRIMARY KEY,
 project INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 run INTEGER REFERENCES runs(id) ON DELETE CASCADE,
 title TEXT NOT NULL,
 severity TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'Open',
 notes TEXT NOT NULL DEFAULT '',
 created INTEGER NOT NULL DEFAULT(unixepoch())
);
INSERT INTO issues(id,project,run,title,severity,status,notes)
 SELECT f.id,r.project,f.run,f.title,f.severity,f.status,f.notes
 FROM findings f JOIN runs r ON r.id=f.run;
DROP TABLE findings;
CREATE UNIQUE INDEX issue_identity ON issues(project,coalesce(run,0),title);
