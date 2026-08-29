namespace Jastri.Desktop.ViewModels;

/// <summary>One broken rule, with the place in the form where it broke.</summary>
public sealed class ProblemViewModel
{
    /// <summary>The JSON Pointer of the value that broke the rule.</summary>
    public string Pointer { get; }

    /// <summary>The name of the field that broke the rule.</summary>
    public string FieldLabel { get; }

    /// <summary>The named steps above the field, joined with a chevron. Empty at the root.</summary>
    public string Trail { get; }

    /// <summary>The wording of the broken rule.</summary>
    public string Message { get; }

    /// <summary>The full path and the raw pointer, shown on hover.</summary>
    public string Detail { get; }

    /// <summary>Creates one problem row.</summary>
    /// <param name="pointer">The JSON Pointer of the value that broke the rule.</param>
    /// <param name="fieldLabel">The name of the field that broke the rule.</param>
    /// <param name="trail">The named steps above the field.</param>
    /// <param name="message">The wording of the broken rule.</param>
    public ProblemViewModel(string pointer, string fieldLabel, string trail, string message)
    {
        Pointer = pointer;
        FieldLabel = fieldLabel;
        Trail = trail;
        Message = message;

        string path = trail.Length > 0 ? trail + " > " + fieldLabel : fieldLabel;
        string shown = pointer.Length > 0 ? pointer : "/";
        Detail = path + "\n" + shown;
    }
}
