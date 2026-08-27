namespace Jastri.Core;

/// <summary>
/// Specifies the type of modification applied to a document.
/// </summary>
public enum ChangeKind
{
    /// <summary>
    /// Indicates that an existing value was replaced.
    /// </summary>
    Set,

    /// <summary>
    /// Indicates that a new value was added.
    /// </summary>
    Insert,

    /// <summary>
    /// Indicates that an existing value was removed.
    /// </summary>
    Remove,

    /// <summary>
    /// Indicates that an existing value was moved to a different location.
    /// </summary>
    Move,

    /// <summary>
    /// Indicates that a previously applied modification was reverted.
    /// </summary>
    Undo,

    /// <summary>
    /// Indicates that a previously undone modification was reapplied.
    /// </summary>
    Redo
}