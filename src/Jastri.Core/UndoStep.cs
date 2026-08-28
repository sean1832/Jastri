namespace Jastri.Core;

/// <summary>
/// Whether an edit starts its own undo step.
/// </summary>
public enum UndoStep
{
    /// <summary>
    /// The edit gets its own undo step.
    /// </summary>
    New,

    /// <summary>
    /// The edit joins the newest step when that step set the same pointer. Typing uses this.
    /// </summary>
    Same
}