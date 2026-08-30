using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class FieldSettingsBoundsTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "price": { "type": "number" },
            "count": { "type": "integer" },
            "title": { "type": "string" }
          }
        }
        """;

    private const string DataJson = """
        {
          "price": 1.5,
          "count": 3,
          "title": "Hello"
        }
        """;

    private static DocumentViewModel Sample(bool designMode, out Document document)
    {
        document = Document.Parse(DataJson, SchemaJson);
        return new DocumentViewModel(document) { IsDesignMode = designMode };
    }

    private static JsonNode? Schema(Document document, string pointer)
    {
        JsonPointer.TryResolve(document.SchemaRoot, pointer, out JsonNode? node);
        return node;
    }

    private static NumberFieldViewModel Number(DocumentViewModel form, string pointer)
    {
        foreach (FieldViewModel field in form.Fields)
        {
            if (field.Pointer == pointer && field is NumberFieldViewModel number)
                return number;
        }
        throw new InvalidOperationException("No number field for " + pointer);
    }

    [Fact]
    public void ShowBounds_OnANumber_IsTrue()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/price");

        Assert.True(form.Settings!.ShowBounds);
    }

    [Fact]
    public void ShowBounds_OnAString_IsFalse()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/title");

        Assert.False(form.Settings!.ShowBounds);
    }

    [Fact]
    public void Minimum_Written_LandsInTheSchema()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");

        form.Settings!.Minimum = "0.5";

        Assert.Equal(0.5, Schema(document, "/properties/price/minimum")?.GetValue<double>());
    }

    [Fact]
    public void Minimum_Written_ReadsBackAsItself()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/price");

        form.Settings!.Minimum = "0.5";

        Assert.Equal("0.5", form.Settings!.Minimum);
    }

    [Fact]
    public void Minimum_Cleared_DropsTheKeyword()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");
        form.Settings!.Minimum = "0.5";

        form.Settings!.Minimum = "";

        Assert.Null(Schema(document, "/properties/price/minimum"));
    }

    [Fact]
    public void Minimum_AboveTheMaximum_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");
        form.Settings!.Maximum = "10";

        form.Settings!.Minimum = "20";

        Assert.Null(Schema(document, "/properties/price/minimum"));
        Assert.Equal("The minimum cannot be above the maximum.", form.Settings!.Refusal);
    }

    [Fact]
    public void Maximum_BelowTheMinimum_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");
        form.Settings!.Minimum = "10";

        form.Settings!.Maximum = "5";

        Assert.Null(Schema(document, "/properties/price/maximum"));
        Assert.Equal("The maximum cannot be below the minimum.", form.Settings!.Refusal);
    }

    [Fact]
    public void Minimum_OnAnInteger_RefusesAFraction()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/count");

        form.Settings!.Minimum = "2.5";

        Assert.Null(Schema(document, "/properties/count/minimum"));
    }

    [Fact]
    public void MultipleOf_Zero_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");

        form.Settings!.MultipleOf = "0";

        Assert.Null(Schema(document, "/properties/price/multipleOf"));
        Assert.Equal("A step must be above zero.", form.Settings!.Refusal);
    }

    [Fact]
    public void MultipleOf_Written_SetsTheSpinnerStep()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/price");

        form.Settings!.MultipleOf = "0.5";

        Assert.Equal(0.5m, Number(form, "/price").Increment);
    }

    [Fact]
    public void Minimum_InEditMode_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: false, out Document document);
        form.SelectField("/price");

        form.Settings!.Minimum = "0.5";

        Assert.Null(Schema(document, "/properties/price/minimum"));
        Assert.Equal("", form.Settings!.Minimum);
    }

    [Fact]
    public void Minimum_Written_LeavesTheDataAlone()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");

        form.Settings!.Minimum = "0.5";

        Assert.Equal(1.5, document.Root?["price"]?.GetValue<double>());
    }

    [Fact]
    public void MultipleOf_OnAnInteger_SetsTheSpinnerStep()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/count");

        form.Settings!.MultipleOf = "2";

        Assert.Equal(2, Schema(document, "/properties/count/multipleOf")?.GetValue<long>());
        Assert.Equal(2m, Number(form, "/count").Increment);
    }

    [Fact]
    public void Minimum_OnAnInteger_SetsTheSpinnerFloor()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/count");

        form.Settings!.Minimum = "5";

        Assert.Equal(5m, Number(form, "/count").Minimum);
    }

    [Fact]
    public void IsInteger_OnANumber_IsFalse()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/price");

        Assert.False(form.Settings!.IsInteger);
    }

    [Fact]
    public void IsInteger_Written_LandsInTheSchema()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");

        form.Settings!.IsInteger = true;

        Assert.Equal("integer", Schema(document, "/properties/price/type")?.GetValue<string>());
    }

    [Fact]
    public void IsInteger_Cleared_GoesBackToNumber()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/count");

        form.Settings!.IsInteger = false;

        Assert.Equal("number", Schema(document, "/properties/count/type")?.GetValue<string>());
    }

    [Fact]
    public void IsInteger_WithAFractionalBound_LeavesTheBound()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");
        form.Settings!.Minimum = "0.5";

        form.Settings!.IsInteger = true;

        Assert.Equal("integer", Schema(document, "/properties/price/type")?.GetValue<string>());
        Assert.Equal(0.5, Schema(document, "/properties/price/minimum")?.GetValue<double>());
    }

    [Fact]
    public void IsInteger_WithAFractionalStep_RoundsTheStepUpToOne()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");
        form.Settings!.MultipleOf = "0.3";

        form.Settings!.IsInteger = true;

        Assert.Equal("integer", Schema(document, "/properties/price/type")?.GetValue<string>());
        Assert.Equal(1, Schema(document, "/properties/price/multipleOf")?.GetValue<long>());
    }

    [Fact]
    public void IsInteger_WithAFractionalStep_RoundsToTheNearestWhole()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");
        form.Settings!.MultipleOf = "2.6";

        form.Settings!.IsInteger = true;

        Assert.Equal(3, Schema(document, "/properties/price/multipleOf")?.GetValue<long>());
    }

    [Fact]
    public void IsInteger_WithAFractionalDefault_RoundsTheDefault()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");
        form.Settings!.Default = "2.4";

        form.Settings!.IsInteger = true;

        Assert.Equal(2, Schema(document, "/properties/price/default")?.GetValue<long>());
    }

    [Fact]
    public void IsInteger_WithAFractionalStep_IsOneUndoStep()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");
        form.Settings!.MultipleOf = "0.3";
        form.Settings!.IsInteger = true;

        document.Undo();

        Assert.Equal("number", Schema(document, "/properties/price/type")?.GetValue<string>());
        Assert.Equal(0.3, Schema(document, "/properties/price/multipleOf")?.GetValue<double>());
    }

    [Fact]
    public void IsInteger_WithAFractionalStep_NamesNoRefusal()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/price");
        form.Settings!.MultipleOf = "0.3";

        form.Settings!.IsInteger = true;

        Assert.Equal("", form.Settings!.Refusal);
        Assert.False(form.Settings!.HasRefusal);
    }

    // A step the value in the file does not fit is a state, not a refused click, so it
    // belongs in the problems panel.
    [Fact]
    public void MultipleOf_ThatTheDataFails_ShowsAProblem()
    {
        using DocumentViewModel form = Sample(designMode: true, out _);
        form.SelectField("/price");

        form.Settings!.MultipleOf = "0.4";

        Assert.Contains(form.Problems, problem => problem.Pointer == "/price");
    }

    [Fact]
    public void IsInteger_InEditMode_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: false, out Document document);
        form.SelectField("/price");

        form.Settings!.IsInteger = true;

        Assert.Equal("number", Schema(document, "/properties/price/type")?.GetValue<string>());
        Assert.False(form.Settings!.IsInteger);
    }

    [Fact]
    public void MultipleOf_AFractionOnAnInteger_WidensTheType()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/count");

        form.Settings!.MultipleOf = "0.5";

        Assert.Equal("number", Schema(document, "/properties/count/type")?.GetValue<string>());
        Assert.Equal(0.5, Schema(document, "/properties/count/multipleOf")?.GetValue<double>());
    }

    [Fact]
    public void MultipleOf_AFractionOnAnInteger_IsOneUndoStep()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/count");
        form.Settings!.MultipleOf = "0.5";

        document.Undo();

        Assert.Equal("integer", Schema(document, "/properties/count/type")?.GetValue<string>());
        Assert.Null(Schema(document, "/properties/count/multipleOf"));
    }

    [Fact]
    public void MultipleOf_AWholeStepOnANumber_LeavesTheType()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/price");

        form.Settings!.MultipleOf = "2";

        Assert.Equal("number", Schema(document, "/properties/price/type")?.GetValue<string>());
    }

    [Fact]
    public void Minimum_AFractionOnAnInteger_IsRefused()
    {
        using DocumentViewModel form = Sample(designMode: true, out Document document);
        form.SelectField("/count");

        form.Settings!.Minimum = "0.5";

        Assert.Null(Schema(document, "/properties/count/minimum"));
        Assert.Equal("integer", Schema(document, "/properties/count/type")?.GetValue<string>());
    }
}
