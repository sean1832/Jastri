namespace Jastri.Desktop.ViewModels;

/// <summary>
/// One step in the breadcrumb trail above the form.
/// </summary>
public sealed class CrumbViewModel
{
    /// <summary>The text on the crumb.</summary>
    public string Label { get; }

    /// <summary>The pointer the form shows when the crumb is clicked.</summary>
    public string Pointer { get; }

    /// <summary>True when another crumb follows, so the view draws a separator.</summary>
    public bool HasNext { get; }

    /// <summary>
    /// Creates one crumb.
    /// </summary>
    /// <param name="label">The text on the crumb.</param>
    /// <param name="pointer">The pointer to show. Empty for the whole document.</param>
    /// <param name="hasNext">Whether a separator follows.</param>
    public CrumbViewModel(string label, string pointer, bool hasNext)
    {
        Label = label;
        Pointer = pointer;
        HasNext = hasNext;
    }
}