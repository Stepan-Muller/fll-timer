import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { useNavigate, useParams } from "react-router-dom";

import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
  DragOverlay,
  defaultDropAnimationSideEffects,
  useDroppable,
} from "@dnd-kit/core";

import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";

import { CSS } from "@dnd-kit/utilities";

// --- Types ---

type Phase = {
  id: number;
  color: string | null;
  name: string;
  order: number;
  robotgame: number;
  missionParts: MissionPart[];
};

type RobotGame = {
  id: number;
  name: string;
  season: number;
};

type MissionOption = {
  id: number;
  description: string;
};

type MissionPart = {
  id: number;
  description: string | null;
  mission: {
    id: number;
    name: string;
    display_number: number | null;
    season?: number;
  };
  mission_options: MissionOption[];
};

// --- Color Helpers (same as Timer.tsx) ---

function getContrastTextColor(hex: string) {
  const clean = hex.replace("#", "");

  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);

  // Perceived luminance formula
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;

  return luminance > 130 ? "#000000" : "#FFFFFF";
}

function accentDark(hex: string) {
  const clean = hex.replace("#", "");
  const r = Math.floor(parseInt(clean.substring(0, 2), 16) * 0.17);
  const g = Math.floor(parseInt(clean.substring(2, 4), 16) * 0.17);
  const b = Math.floor(parseInt(clean.substring(4, 6), 16) * 0.17);

  return `rgb(${r}, ${g}, ${b})`;
}

// --- Sub-Components ---

function DroppableSidebar({ id, children }: { id: string; children: React.ReactNode }) {
  const { setNodeRef } = useDroppable({ id });

  return (
    <div
      ref={setNodeRef}
      className="px-6 py-2 bg-gray-800 min-h-full flow-root"
    >
      {children}
    </div>
  );
}

function MissionPartItem({ part, isOverlay }: { part: MissionPart; isOverlay?: boolean }) {
  return (
    <div
      className={`p-4 pt-3 bg-gray-700 rounded-lg shadow overflow-hidden font-normal border transition-colors ${
        isOverlay ? "border-blue-500 cursor-grabbing bg-gray-600" : "border-transparent cursor-grab"
      }`}
    >
      <div className="font-bold mb-2">
        {part.mission.display_number &&
          `M${String(part.mission.display_number).padStart(2, "0")} `}
        {part.mission.name}
      </div>
      {part.description && <div className="mb-2 text-gray-300">{part.description}</div>}
      <div className="flex w-full outline rounded overflow-hidden outline-1 outline-gray-600">
        {part.mission_options.map((option) => (
          <div
            key={option.id}
            className="flex-1 p-2 text-sm border-l border-gray-600 bg-gray-800 first:border-l-0"
          >
            {option.description}
          </div>
        ))}
      </div>
    </div>
  );
}

function SortableMissionPart({ part, disableSorting }: { part: MissionPart; disableSorting?: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({
      id: part.id,
      data: { type: "missionpart", part },
    });

  const style = {
    transform: CSS.Translate.toString(transform),
    // Disable transition for the inventory items so they don't slide around
    transition: disableSorting ? undefined : transition,
    opacity: isDragging ? 0.3 : 1,
    position: "relative" as const,
    zIndex: isDragging ? 10 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners} className="my-4">
      <MissionPartItem part={part} />
    </div>
  );
}

function Phase({
  phase,
  updatePhaseName,
  updatePhaseColor,
  deletePhase,
  children,
}: {
  phase: Phase;
  updatePhaseName: (id: number, name: string) => void;
  updatePhaseColor: (id: number, color: string) => void;
  deletePhase: (id: number) => void;
  children: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef: setSortableRef, transform, transition, isDragging } =
    useSortable({
      id: phase.id,
      data: { type: "phase", phase },
    });

  const { setNodeRef: setDroppableRef } = useDroppable({ id: phase.id });

  const baseColor = "#" + (phase.color || "374151");
  const textColor = getContrastTextColor(baseColor);

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    opacity: isDragging ? 0.3 : 1,
    backgroundColor: accentDark(baseColor),
    outlineColor: baseColor,
  };

  return (
    <div
      ref={setSortableRef}
      style={style}
      className="mt-6 font-bold rounded-lg outline outline-1 overflow-hidden transition-all"
    >
      {/* Phase header */}
      <div
        className="flex items-center gap-2 w-full px-4 py-2 font-bold"
        style={{
          backgroundColor: baseColor,
          color: textColor,
        }}
      >
        <div
          {...attributes}
          {...listeners}
          className="pr-1 cursor-grab opacity-75 hover:opacity-100 transition-opacity select-none"
          title="drag phase"
        >
          ☰
        </div>

        <input
          type="text"
          value={phase.name}
          onChange={(e) => updatePhaseName(phase.id, e.target.value)}
          className="flex-1 min-w-0 bg-transparent focus:outline-none font-bold"
          style={{ color: textColor }}
        />

        {/* Color picker & delete buttons */}
        <div className="flex items-center gap-3 text-lg font-normal">
          <label
            htmlFor={`color-${phase.id}`}
            className="cursor-pointer opacity-80 hover:opacity-100 transition-opacity flex items-center"
            title="change phase color"
          >
            <i className="uil uil-palette"></i>
            <input
              id={`color-${phase.id}`}
              type="color"
              className="sr-only"
              value={baseColor}
              onChange={(e) => updatePhaseColor(phase.id, e.target.value)}
            />
          </label>

          <button
            onClick={() => deletePhase(phase.id)}
            className="underline text-red-500 hover:text-red-400 flex items-center"
            title="delete phase"
          >
            <i className="uil uil-trash-alt"></i>
          </button>
        </div>
      </div>

      {/* Phase body */}
      <div ref={setDroppableRef} className="px-4 flow-root min-h-[80px]">
        {children}
      </div>
    </div>
  );
}

// --- Main Component ---

export default function RobotGameEditor() {
  const { robotgameId } = useParams<{ robotgameId: string }>();

  const [robotgame, setRobotgame] = useState<RobotGame | null>(null);
  const [phases, setPhases] = useState<Phase[]>([]);
  const [missionParts, setMissionParts] = useState<MissionPart[]>([]);
  const [loading, setLoading] = useState(true);

  const [activePart, setActivePart] = useState<MissionPart | null>(null);
  const [activePhase, setActivePhase] = useState<Phase | null>(null);

  const sourceContainerRef = useRef<string | number | null>(null);

  const navigate = useNavigate();

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    })
  );

  const findContainer = (id: number | string) => {
    if (id === "unassigned") return "unassigned";

    // Check inventory (ensure string comparison)
    if (missionParts.some((p) => String(p.id) === String(id))) {
      return "unassigned";
    }

    // Check phases
    const phaseMatch = phases.find(
      (p) =>
        String(p.id) === String(id) ||
        p.missionParts?.some((m) => String(m.id) === String(id))
    );

    return phaseMatch ? phaseMatch.id : null;
  };

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      setLoading(true);

      const id = Number(robotgameId);
      if (!robotgameId || Number.isNaN(id)) {
        console.error("Invalid robotgameId:", robotgameId);
        if (!cancelled) {
          setRobotgame(null);
          setLoading(false);
        }
        return;
      }

      // 1. Load existing RobotGame to get its season
      const { data: game, error: gameError } = await supabase
        .from("robotgames")
        .select("id, name, season")
        .eq("id", id)
        .single();

      if (gameError || !game) {
        console.error("Error loading robotgame:", gameError?.message);
        if (!cancelled) {
          setRobotgame(null);
          setLoading(false);
        }
        return;
      }

      // 2. Load only mission_parts belonging to this RobotGame's season
      const { data: partsData, error: partsError } = await supabase
        .from("mission_parts")
        .select(
          `id, description, mission:missions!inner(id, name, display_number, season), mission_options(id, description)`
        )
        .eq("mission.season", game.season)
        .order("id", { ascending: true });

      if (partsError) {
        console.error("Error loading mission parts:", partsError.message);
      }

      const allParts: MissionPart[] = (partsData || []).map((p: any) => ({
        ...p,
        mission: Array.isArray(p.mission) ? p.mission[0] : p.mission,
        mission_options: [...(p.mission_options || [])].sort(
          (a: MissionOption, b: MissionOption) => a.id - b.id
        ),
      }));

      // 3. Load existing phases and assigned mission parts
      const { data: phasesData, error: phasesError } = await supabase
        .from("phases")
        .select("id, color, name, order, robotgame")
        .eq("robotgame", game.id)
        .order("order", { ascending: true });

      if (phasesError) {
        console.error("Error loading phases:", phasesError.message);
      }

      let loadedPhases: Phase[] = [];
      const assignedPartIds = new Set<number>();

      if (phasesData && phasesData.length > 0) {
        const phaseIds = phasesData.map((p) => p.id);
        const { data: linksData, error: linksError } = await supabase
          .from("mission_parts_phases")
          .select("mission_part, phase, order")
          .in("phase", phaseIds)
          .order("order", { ascending: true });

        if (linksError) {
          console.error("Error loading phase mission parts:", linksError.message);
        }

        const partsById = new Map<number, MissionPart>(
          allParts.map((part) => [part.id, part])
        );

        loadedPhases = phasesData.map((phase) => {
          const phaseParts = (linksData || [])
            .filter((link) => link.phase === phase.id)
            .sort((a, b) => a.order - b.order)
            .map((link) => partsById.get(link.mission_part))
            .filter((part): part is MissionPart => Boolean(part));

          phaseParts.forEach((part) => assignedPartIds.add(part.id));

          return {
            ...phase,
            missionParts: phaseParts,
          };
        });
      }

      const unassignedParts = allParts.filter((part) => !assignedPartIds.has(part.id));

      if (!cancelled) {
        setRobotgame(game);
        setPhases(loadedPhases);
        setMissionParts(unassignedParts);
        setLoading(false);
      }
    };

    init();

    return () => {
      cancelled = true;
    };
  }, [robotgameId]);

  const handleDragStart = (event: any) => {
    const { active } = event;
    const container = findContainer(active.id);
    sourceContainerRef.current = container;

    if (active.data.current.type === "missionpart") {
      setActivePart(active.data.current.part);
    } else {
      setActivePhase(active.data.current.phase);
    }
  };

  const handleDragOver = (event: any) => {
    const { active, over } = event;
    if (!over) return;

    const activeId = active.id;
    const overId = over.id;

    const activeContainer = findContainer(activeId);
    const overContainer = findContainer(overId);

    if (!activeContainer || !overContainer) return;

    // 1. INTERNAL REORDERING (Same Phase)
    if (activeContainer === overContainer && activeContainer !== "unassigned") {
      setPhases((prev) =>
        prev.map((ph) => {
          if (ph.id === activeContainer) {
            const oldIndex = ph.missionParts.findIndex((m) => String(m.id) === String(activeId));
            const newIndex = ph.missionParts.findIndex((m) => String(m.id) === String(overId));

            if (oldIndex !== newIndex && oldIndex !== -1 && newIndex !== -1) {
              return { ...ph, missionParts: arrayMove(ph.missionParts, oldIndex, newIndex) };
            }
          }
          return ph;
        })
      );
      return;
    }

    // 2. CROSS-CONTAINER MOVE (Inventory <-> Phase or Phase <-> Phase)
    if (activeContainer !== overContainer) {
      setPhases((prev) => {
        let movedItem: MissionPart | undefined;

        // Extract item from source
        if (activeContainer === "unassigned") {
          movedItem = missionParts.find((m) => String(m.id) === String(activeId));
          if (movedItem) setMissionParts((p) => p.filter((i) => String(i.id) !== String(activeId)));
        } else {
          movedItem = prev
            .find((p) => p.id === activeContainer)
            ?.missionParts.find((m) => String(m.id) === String(activeId));
        }

        if (!movedItem) return prev;

        // Remove from source phase
        const cleanedPhases = prev.map((ph) =>
          ph.id === activeContainer
            ? { ...ph, missionParts: ph.missionParts.filter((m) => String(m.id) !== String(activeId)) }
            : ph
        );

        // Handle move back to inventory
        if (overContainer === "unassigned") {
          setMissionParts((p) => {
            if (p.some((i) => String(i.id) === String(activeId))) return p;
            return [...p, movedItem!].sort((a, b) => a.id - b.id);
          });
          return cleanedPhases;
        }

        // Add to destination phase
        return cleanedPhases.map((ph) => {
          if (ph.id === overContainer) {
            const overIndex = ph.missionParts.findIndex((m) => String(m.id) === String(overId));
            const newIndex = overIndex >= 0 ? overIndex : ph.missionParts.length;

            const filtered = ph.missionParts.filter((m) => String(m.id) !== String(activeId));
            const updated = [...filtered];
            updated.splice(newIndex, 0, movedItem!);
            return { ...ph, missionParts: updated };
          }
          return ph;
        });
      });
    }
  };

  const handleDragEnd = async (event: any) => {
    const { active, over } = event;
    setActivePart(null);
    setActivePhase(null);

    if (!over) {
      sourceContainerRef.current = null;
      return;
    }

    const activeId = active.id;
    const overId = over.id;
    const startContainer = sourceContainerRef.current;
    const currentContainer = findContainer(activeId);

    // 1. PHASE REORDERING
    if (active.data.current?.type === "phase") {
      if (activeId !== overId) {
        const oldIdx = phases.findIndex((p) => p.id === activeId);
        const newIdx = phases.findIndex((p) => p.id === overId);
        const updated = arrayMove(phases, oldIdx, newIdx).map((p, i) => ({ ...p, order: i }));
        setPhases(updated);
        await updatePhasesOrder(updated);
      }
      return;
    }

    // 2. MISSION PART SYNC
    if (active.data.current?.type === "missionpart") {
      if (currentContainer && currentContainer !== "unassigned") {
        await persistPartInPhase(activeId as number, currentContainer as number, phases);

        if (startContainer && startContainer !== "unassigned" && startContainer !== currentContainer) {
          await persistPartInPhase(null, startContainer as number, phases);
        }
      } else if (currentContainer === "unassigned" && startContainer !== "unassigned") {
        await removePartFromPhase(activeId as number);
        await persistPartInPhase(null, startContainer as number, phases);
      }
    }

    sourceContainerRef.current = null;
  };

  const updatePhasesOrder = async (updatedPhases: Phase[]) => {
    const payload = updatedPhases.map((phase) => ({
      id: phase.id,
      order: phase.order,
      robotgame: robotgame?.id,
      name: phase.name,
    }));

    const { error } = await supabase
      .from("phases")
      .upsert(payload, { onConflict: "id" });

    if (error) {
      console.error("Error syncing phase order:", error.message);
    }
  };

  const removePartFromPhase = async (partId: number) => {
    const currentPhaseIds = phases.map((p) => p.id);
    const { error } = await supabase
      .from("mission_parts_phases")
      .delete()
      .eq("mission_part", partId)
      .in("phase", currentPhaseIds);

    if (error) console.error("Error removing part from game phases:", error.message);
  };

  const persistPartInPhase = async (partId: number | null, phaseId: number, currentPhases: Phase[]) => {
    const targetPhase = currentPhases.find((p) => p.id === phaseId);
    if (!targetPhase) return;

    const currentPhaseIds = currentPhases.map((p) => p.id);

    if (partId) {
      await supabase
        .from("mission_parts_phases")
        .delete()
        .eq("mission_part", partId)
        .in("phase", currentPhaseIds);
    }

    const payload = targetPhase.missionParts.map((part, index) => ({
      mission_part: part.id,
      phase: phaseId,
      order: index,
    }));

    if (payload.length > 0) {
      const { error } = await supabase
        .from("mission_parts_phases")
        .upsert(payload, { onConflict: "mission_part,phase" });

      if (error) console.error("Error syncing phase parts:", error.message);
    }
  };

  const addPhase = async () => {
    if (!robotgame) {
      console.error("Cannot add phase: Robot game not loaded.");
      return;
    }

    const newOrder = phases.length;
    const defaultName = "New Phase";

    const { data, error } = await supabase
      .from("phases")
      .insert({
        name: defaultName,
        robotgame: robotgame.id,
        order: newOrder,
        color: null,
      })
      .select()
      .single();

    if (error) {
      console.error("Error creating phase in database:", error.message);
      return;
    }

    if (data) {
      const savedPhase: Phase = {
        ...data,
        missionParts: [],
      };

      setPhases((prev) => [...prev, savedPhase]);
    }
  };

  const deletePhase = async (id: number) => {
    const phaseToDelete = phases.find((p) => p.id === id);
    if (!phaseToDelete) return;

    if (phaseToDelete.missionParts.length > 0) {
      setMissionParts((prev) => {
        const updated = [...prev, ...phaseToDelete.missionParts];
        return updated.sort((a, b) => a.id - b.id);
      });
    }

    const remainingPhases = phases
      .filter((p) => p.id !== id)
      .map((p, index) => ({
        ...p,
        order: index,
      }));

    setPhases(remainingPhases);

    try {
      const { error: deleteError } = await supabase
        .from("phases")
        .delete()
        .eq("id", id);

      if (deleteError) throw deleteError;

      if (remainingPhases.length > 0) {
        const payload = remainingPhases.map((p) => ({
          id: p.id,
          order: p.order,
          name: p.name,
          robotgame: robotgame?.id,
        }));

        await supabase.from("phases").upsert(payload);
      }
    } catch (error: any) {
      console.error("Error during phase deletion:", error.message);
    }
  };

  const updatePhaseName = async (id: number, name: string) => {
    setPhases((prev) =>
      prev.map((p) => (p.id === id ? { ...p, name } : p))
    );

    const { error } = await supabase
      .from("phases")
      .update({ name })
      .eq("id", id);

    if (error) {
      console.error(`Error updating phase ${id} name:`, error.message);
    }
  };

  const updatePhaseColor = async (id: number, color: string) => {
    const hexValue = color.startsWith("#") ? color.slice(1) : color;

    setPhases((prev) =>
      prev.map((p) => (p.id === id ? { ...p, color: hexValue } : p))
    );

    const { error } = await supabase
      .from("phases")
      .update({ color: hexValue })
      .eq("id", id);

    if (error) console.error("Error updating phase color:", error.message);
  };

  const updateRobotGameName = async (name: string) => {
    if (!robotgame) return;

    setRobotgame({ ...robotgame, name });

    const { error } = await supabase
      .from("robotgames")
      .update({ name })
      .eq("id", robotgame.id);

    if (error) {
      console.error("Error updating robot game name:", error.message);
    }
  };

  if (!loading && !robotgame) {
    return (
      <div className="h-screen bg-gray-900 flex flex-col items-center justify-center gap-4 text-white">
        <div>Robot Game not found.</div>
        <button
          onClick={() => navigate("/robotgameslist")}
          className="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg font-bold"
        >
          Back to Robot Games
        </button>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen bg-gray-900 text-white font-sans flex flex-col overflow-hidden">
      <header className="w-full flex justify-between bg-gray-800 shadow-md sticky top-0 z-10 text-3xl font-bold">
        <div className="pl-6 my-4 w-[calc(50%-16px)] text-left">
          <button
            onClick={() => navigate(`/robotgameslist`)}
            className="underline hover:text-gray-300"
          >
            HobbyRobot FLL scorer
          </button>
        </div>
        <input
          type="text"
          placeholder={loading ? "" : "Untitled Robot Game"}
          disabled={loading}
          value={robotgame?.name || ""}
          onChange={(e) => updateRobotGameName(e.target.value)}
          className="px-6 py-4 w-[calc(50%+16px)] bg-gray-800 hover:bg-gray-700 disabled:hover:bg-gray-800 text-right"
        />
      </header>

      <div className="flex flex-1 overflow-hidden">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
        >
          {/* LEFT Sidebar */}
          <div className="w-[calc(50%-16px)] bg-gray-800 overflow-y-auto">
            {loading ? (
              <div className="h-full flex items-center justify-center">
                <div className="w-12 h-12 border-4 border-gray-500 border-t-transparent rounded-full animate-spin"></div>
              </div>
            ) : (
              <DroppableSidebar id="unassigned">
                <SortableContext
                  id="unassigned"
                  items={missionParts.map((p) => p.id)}
                  strategy={() => null}
                >
                  {missionParts.map((part) => (
                    <SortableMissionPart key={part.id} part={part} disableSorting={true} />
                  ))}
                </SortableContext>
              </DroppableSidebar>
            )}
          </div>

          {/* RIGHT Workspace */}
          <div
            className={`w-[calc(50%+16px)] bg-gray-900 overflow-y-auto ${
              loading ? "" : "p-6 pt-0"
            }`}
          >
            {loading ? (
              <div className="h-full flex items-center justify-center">
                <div className="w-12 h-12 border-4 border-gray-500 border-t-transparent rounded-full animate-spin"></div>
              </div>
            ) : (
              <>
                <SortableContext items={phases.map((p) => p.id)} strategy={verticalListSortingStrategy}>
                  {phases.map((phase) => (
                    <Phase
                      key={phase.id}
                      phase={phase}
                      updatePhaseName={updatePhaseName}
                      updatePhaseColor={updatePhaseColor}
                      deletePhase={deletePhase}
                    >
                      <SortableContext
                        id={String(phase.id)}
                        items={phase.missionParts.map((p) => p.id)}
                        strategy={verticalListSortingStrategy}
                      >
                        {phase.missionParts.map((part) => (
                          <SortableMissionPart key={part.id} part={part} />
                        ))}
                      </SortableContext>
                    </Phase>
                  ))}
                </SortableContext>
                <button
                  onClick={addPhase}
                  className="mt-6 w-full px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg font-bold"
                >
                  Create New Phase
                </button>
              </>
            )}
          </div>

          <DragOverlay
            dropAnimation={{
              sideEffects: defaultDropAnimationSideEffects({
                styles: { active: { opacity: "0.3" } },
              }),
            }}
          >
            {activePart ? <MissionPartItem part={activePart} isOverlay /> : null}
            {activePhase ? (
              <div className="opacity-90 shadow-2xl scale-105">
                <Phase
                  phase={activePhase}
                  updatePhaseName={() => {}}
                  updatePhaseColor={() => {}}
                  deletePhase={() => {}}
                >
                  {activePhase.missionParts.map((p) => (
                    <div key={p.id} className="my-4">
                      <MissionPartItem part={p} />
                    </div>
                  ))}
                </Phase>
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      </div>
    </div>
  );
}