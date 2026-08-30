namespace Jastri.Desktop.ViewModels;

/// <summary>
/// What a broken rule does to a save.
/// </summary>
public enum SaveGuard
{
    /// <summary>
    /// The file is written whatever the rules say.
    /// </summary>
    Off,
    /// <summary>
    /// The user is asked before the file is written.
    /// </summary>
    Warn,
    /// <summary>
    /// The file is not written.
    /// </summary>
    Block,
}
